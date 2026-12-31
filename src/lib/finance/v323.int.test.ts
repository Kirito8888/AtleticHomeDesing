// v3.23 · Integración con BD real: metas, previsión, patrimonio, suscripciones detectadas, gastos compartidos y aislamiento.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { testStamp } from "@/test/stamp";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("finanzas v3.23 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let fin: typeof import("./service");
  let savings: typeof import("./savings-service");
  let split: typeof import("./split-service");
  let fc: typeof import("./forecast-service");
  let A: string;
  let B: string;
  let C: string;
  let bank: string;
  const T = toIsoDay(today());
  const inDays = (n: number) => toIsoDay(addDays(dateOnly(T), n));

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    fin = await import("./service");
    savings = await import("./savings-service");
    split = await import("./split-service");
    fc = await import("./forecast-service");
    const s = testStamp();
    const mk = async (k: string) => (await prisma.user.create({ data: { email: `v323-${k}-${s}@test.dev`, name: k } })).id;
    [A, B, C] = [await mk("a"), await mk("b"), await mk("c")];
    bank = (await fin.createAccount(A, { name: "Banco", type: "ASSET", openingBalanceCents: 100_000 })).id;
  });

  afterAll(async () => {
    const { purgeUser } = await import("@/lib/account/service");
    for (const id of [A, B, C]) await prisma.user.findUnique({ where: { id } }).then((u) => (u ? purgeUser(id) : undefined));
  });

  const spend = (description: string, amountCents: number, date: string) => fin.createTransaction(A, { mode: "simple", kind: "EXPENSE", date, description, amountCents, moneyAccountId: bank });

  it("metas: apuntar no toca las cuentas, no se retira de más y son solo de su dueña", async () => {
    const before = await prisma.posting.count({ where: { account: { userId: A } } });
    await expect(savings.createSavingsGoal(A, { name: "Ayer", targetCents: 1, dueOn: inDays(-1), savedCents: 0 }, T)).rejects.toThrow(/posterior/);
    const { id } = await savings.createSavingsGoal(A, { name: "Jabalina", targetCents: 60_000, dueOn: inDays(100), savedCents: 10_000 }, T);
    await savings.addSavingsEntry(A, id, { amountCents: 5_000, date: T }, T);
    await expect(savings.addSavingsEntry(A, id, { amountCents: -15_001, date: T }, T)).rejects.toThrow(/retirar/);
    await expect(savings.addSavingsEntry(A, id, { amountCents: 1, date: inDays(1) }, T)).rejects.toThrow(/futura/);
    // Dos retiradas a la vez: solo cabe una
    const both = await Promise.allSettled([1, 2].map(() => savings.addSavingsEntry(A, id, { amountCents: -10_000, date: T }, T)));
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [g] = await savings.listSavings(A, T);
    expect(g).toMatchObject({ savedCents: 5_000, status: "ACTIVE" });
    expect(await prisma.posting.count({ where: { account: { userId: A } } })).toBe(before);
    // Borrar la aportación que sostiene una retirada dejaría la meta en negativo
    const first = g.entries.find((e) => e.amountCents === 10_000)!;
    await expect(savings.deleteSavingsEntry(A, id, first.id)).rejects.toThrow(/retirar/);
    expect(await savings.listSavings(B, T)).toEqual([]);
    await expect(savings.deleteSavingsGoal(B, id)).rejects.toThrow(/no encontrada/);
    await expect(savings.deleteSavingsEntry(B, id, first.id)).rejects.toThrow(/no encontrada/);
  });

  it("previsión: suscripciones, viajes y mis cuotas de club; ni pausadas, ni pagadas, ni de otra persona", async () => {
    await prisma.subscription.createMany({
      data: [
        { userId: A, name: "Gimnasio", amountCents: 3_000, interval: "MONTHLY", nextChargeDate: dateOnly(inDays(5)), accountId: bank },
        { userId: A, name: "Pausada", amountCents: 9_999, interval: "MONTHLY", nextChargeDate: dateOnly(inDays(5)), accountId: bank, isActive: false },
      ],
    });
    await prisma.trip.create({ data: { userId: A, name: "León", startsOn: dateOnly(inDays(40)), budget: { transport: 20_000 }, reimbursableCents: 5_000 } });
    const org = await prisma.organization.create({ data: { name: `Club v323 ${testStamp()}`, createdById: C } as never });
    try {
      const mine = await prisma.orgMember.create({ data: { orgId: org.id, userId: A, status: "ACTIVE" } });
      const other = await prisma.orgMember.create({ data: { orgId: org.id, userId: B, status: "ACTIVE" } });
      const fee = { orgId: org.id, amountCents: 2_500, dueDate: dateOnly(inDays(10)) };
      await prisma.orgFee.createMany({ data: [{ ...fee, memberId: mine.id, concept: "Enero" }, { ...fee, memberId: mine.id, concept: "Pagada", status: "PAID" }, { ...fee, memberId: other.id, concept: "Ajena" }] });
      const f = await fc.financeForecast(A, T);
      expect(f.items.filter((i) => i.kind === "FEE").map((i) => i.label)).toEqual([`${org.name}: Enero`]);
      expect(f.items.some((i) => i.label === "Pausada")).toBe(false);
      expect(f).toMatchObject({ balanceCents: 100_000, reimbursementCents: 5_000 });
      expect(f.points.map((p) => p.out)).toEqual([
        { subscriptions: 3_000, trips: 0, fees: 2_500 },
        { subscriptions: 6_000, trips: 20_000, fees: 2_500 },
        { subscriptions: 9_000, trips: 20_000, fees: 2_500 },
      ]);
      expect(f.points[0].balanceCents).toBe(94_500);
      expect((await fc.financeForecast(B, T)).items.map((i) => i.amountCents)).toEqual([2_500]);
    } finally {
      await prisma.organization.delete({ where: { id: org.id } });
    }
  });

  it("patrimonio: el cierre de hoy cuadra con las cuentas; lo de fecha futura aún no cuenta", async () => {
    await spend("Futuro", 700, inDays(3));
    const rows = await fc.netWorthHistory(A, T);
    expect(rows.at(-1)).toMatchObject({ month: T.slice(0, 7), netCents: 100_000 });
    expect(await fc.netWorthHistory(B, T)).toEqual([]);
  });

  it("patrimonio: un extracto anterior al alta no sale en negativo; el saldo inicial cuenta desde el primer movimiento", async () => {
    await spend("Anterior al alta", 1_000, inDays(-65));
    const rows = await fc.netWorthHistory(A, T);
    expect(rows[0]).toMatchObject({ month: inDays(-65).slice(0, 7), netCents: 99_000 });
    expect(rows.at(-1)!.netCents).toBe(99_000);
  });

  it("detecta un pago mensual, no escribe nada y al descartarlo no vuelve", async () => {
    for (const d of [-65, -35, -5]) await spend("RECIBO STREAMING PLUS", 1_299, inDays(d));
    const count = await prisma.subscription.count({ where: { userId: A } });
    const found = await fc.detectedSubscriptions(A, T);
    expect(found).toMatchObject([{ key: "streaming plus", amountCents: 1_299, interval: "MONTHLY", accountId: bank }]);
    expect(await prisma.subscription.count({ where: { userId: A } })).toBe(count);
    expect(await fc.detectedSubscriptions(B, T)).toEqual([]);
    await fc.dismissDetected(B, "streaming plus");
    expect(await fc.detectedSubscriptions(A, T)).toHaveLength(1);
    await fc.dismissDetected(A, "streaming plus");
    await fc.dismissDetected(A, "streaming plus");
    expect(await fc.detectedSubscriptions(A, T)).toEqual([]);
  });

  it("gastos compartidos: reparto, pago, personas y aislamiento; sin tocar las cuentas", async () => {
    const before = await prisma.financialTransaction.count({ where: { userId: A } });
    await expect(split.createSplitGroup(A, { name: "X", people: ["Ana", "ANA"] })).rejects.toThrow(/mismo nombre/);
    await expect(split.createSplitGroup(A, { name: "X", people: ["yo"] })).rejects.toThrow(/mismo nombre/);
    const { id } = await split.createSplitGroup(A, { name: "Piso", people: ["Ana", "Luis"] });
    const members = (await split.listSplitGroups(A))[0].members;
    const [me, ana, luis] = members.map((m) => m.id);
    await split.addSplitMovement(A, id, { kind: "EXPENSE", date: T, description: "Cena", amountCents: 1_000, paidById: me, memberIds: [me, ana, luis] });
    await split.addSplitMovement(A, id, { kind: "EXPENSE", date: T, description: "Luz", amountCents: 500, paidById: ana, shares: [{ memberId: me, amountCents: 400 }, { memberId: ana, amountCents: 100 }] });
    await expect(split.addSplitMovement(A, id, { kind: "EXPENSE", date: T, description: "Mal", amountCents: 500, paidById: me, shares: [{ memberId: ana, amountCents: 499 }] })).rejects.toThrow(/no suma/);
    let [g] = await split.listSplitGroups(A);
    expect(g.totalCents).toBe(1_500);
    expect(g.members.reduce((a, m) => a + m.balanceCents, 0)).toBe(0);
    expect(g.debts.every((d) => d.amountCents > 0)).toBe(true);
    for (const d of g.debts) await split.addSplitMovement(A, id, { kind: "SETTLEMENT", date: T, amountCents: d.amountCents, paidById: d.fromId, toId: d.toId });
    [g] = await split.listSplitGroups(A);
    expect(g).toMatchObject({ debts: [], totalCents: 1_500 });
    await expect(split.updateSplitGroup(A, id, { removePerson: ana })).rejects.toThrow(/tiene apuntes/);
    await expect(split.updateSplitGroup(A, id, { removePerson: me })).rejects.toThrow(/no puedes/);
    await expect(split.updateSplitGroup(A, id, { addPerson: "ana" })).rejects.toThrow(/ese nombre/);
    // Personas de otro grupo no valen
    const other = await split.createSplitGroup(B, { name: "Otro", people: ["Eva"] });
    const eva = (await split.listSplitGroups(B))[0].members[1].id;
    await expect(split.addSplitMovement(A, id, { kind: "EXPENSE", date: T, description: "Mal", amountCents: 1, paidById: eva, memberIds: [me] })).rejects.toThrow(/no es de este grupo/);
    await expect(split.addSplitMovement(A, other.id, { kind: "EXPENSE", date: T, description: "Mal", amountCents: 1, paidById: eva, memberIds: [eva] })).rejects.toThrow(/no encontrado/);
    await expect(split.deleteSplitMovement(B, id, g.movements[0].id)).rejects.toThrow(/no encontrado/);
    await expect(split.deleteSplitGroup(B, id)).rejects.toThrow(/no encontrado/);
    expect(await prisma.financialTransaction.count({ where: { userId: A } })).toBe(before);
  });

  it("exportar, restaurar en una cuenta vacía y borrar la cuenta", async () => {
    const { exportAccount, purgeUser } = await import("@/lib/account/service");
    const { restoreExport } = await import("@/lib/account/restore");
    const json = JSON.parse(JSON.stringify(await exportAccount(A)));
    expect(json.finance.savingsGoals).toHaveLength(1);
    expect(json.finance.subscriptionDismissals.map((d: { key: string }) => d.key)).toEqual(["streaming plus"]);
    expect(JSON.stringify(json.finance)).not.toContain("Eva");
    await restoreExport(C, json);
    const strip = (g: Awaited<ReturnType<typeof split.listSplitGroups>>[number]) => ({ name: g.name, total: g.totalCents, people: g.members.map((m) => [m.name, m.isMe, m.balanceCents]), moves: g.movements.map((m) => [m.kind, m.description, m.amountCents, m.paidBy]).sort() });
    expect((await split.listSplitGroups(C)).map(strip)).toEqual((await split.listSplitGroups(A)).map(strip));
    expect((await savings.listSavings(C, T)).map((g) => [g.name, g.savedCents, g.dueOn])).toEqual((await savings.listSavings(A, T)).map((g) => [g.name, g.savedCents, g.dueOn]));
    await purgeUser(A);
    expect(await prisma.splitGroup.count({ where: { userId: A } })).toBe(0);
    expect(await prisma.savingsGoal.count({ where: { userId: A } })).toBe(0);
  });
});
