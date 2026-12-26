// Integración con BD real (v3.12 E9): cuotas de fichas, resumen y paso a Finanzas.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "COACH" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

describe.skipIf(!process.env.DATABASE_URL)("E9 · cuotas de las fichas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let D: typeof import("@/lib/dates");
  let svc: typeof import("./fees-service");
  let list: typeof import("@/app/api/coach/athletes/[id]/fees/route");
  let one: typeof import("@/app/api/coach/athletes/[id]/fees/[feeId]/route");
  let income: typeof import("@/app/api/coach/athletes/[id]/fees/[feeId]/income/route");
  let account = "";
  let today = "";
  const t = testStamp();
  const U: Record<string, string> = {};
  const req = (method: string, body?: unknown) => new NextRequest("http://localhost:3000/x", { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string) => void (current = { id: U[k], role: "COACH" });
  const ficha = async (alias: string) => (await (await import("./service")).createManagedAthlete({ id: U.owner, role: "COACH" }, { alias, category: "Sub-18", consent: true })).userId;
  const fee = async (id: string, x: object = {}) => {
    const r = await list.POST(req("POST", { concept: "E9 enero", amount: "25,50", dueDate: today, ...x }), ctx({ id }));
    expect(r.status).toBe(201);
    return (await r.json()).id as string;
  };
  const patch = (id: string, feeId: string, body: unknown) => one.PATCH(req("PATCH", body), ctx({ id, feeId }));
  const accept = (id: string, feeId: string, x: object = {}) => income.POST(req("POST", { accountId: account, date: today, description: "Cuota · enero", ...x }), ctx({ id, feeId }));

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    D = await import("@/lib/dates");
    today = D.toIsoDay(D.today());
    svc = await import("./fees-service");
    list = await import("@/app/api/coach/athletes/[id]/fees/route");
    one = await import("@/app/api/coach/athletes/[id]/fees/[feeId]/route");
    income = await import("@/app/api/coach/athletes/[id]/fees/[feeId]/income/route");
    for (const k of ["owner", "other"]) U[k] = (await prisma.user.create({ data: { email: `e9-${k}-${t}@test.dev`, role: "COACH", passwordHash: "x" } })).id;
    account = (await prisma.financialAccount.create({ data: { userId: U.owner, name: "Banco", type: "ASSET" } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { managedById: { in: Object.values(U) } } });
    await prisma.financialTransaction.deleteMany({ where: { userId: { in: Object.values(U) } } }); // los asientos bloquean borrar la cuenta (FK Restrict)
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("apuntar, pagar y pasar a Finanzas solo al aceptar, una vez; borrar el ingreso deja repetirlo", async () => {
    const id = await ficha("E9 Paga");
    as("owner");
    const f = await fee(id);
    expect((await accept(id, f)).status).toBe(409); // aún sin pagar
    expect((await patch(id, f, { status: "PAID", paidAt: D.toIsoDay(D.addDays(D.today(), 1)) })).status).toBe(400);
    expect((await patch(id, f, { status: "PAID" })).status).toBe(200);
    expect(await prisma.financialTransaction.count({ where: { userId: U.owner } })).toBe(0); // pagar no escribe en Finanzas
    expect((await accept(id, f, { description: "Cuota de e9 PAGA" })).status).toBe(400);
    const other = await prisma.financialAccount.create({ data: { userId: U.other, name: "Banco", type: "ASSET" } });
    expect((await accept(id, f, { accountId: other.id })).status).toBe(400);
    const rs = await Promise.all([accept(id, f), accept(id, f)]); // doble toque
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    const txs = await prisma.financialTransaction.findMany({ where: { userId: U.owner }, include: { postings: true } });
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ kind: "INCOME", description: "Cuota · enero" });
    expect(txs[0].postings.find((p) => p.accountId === account)?.amountCents).toBe(2550);
    expect(JSON.stringify(txs)).not.toContain(id);
    expect((await patch(id, f, { status: "PENDING" })).status).toBe(409);
    expect((await svc.listFichaFees(current, id))[0]).toMatchObject({ inFinance: true, status: "PAID" });
    await prisma.financialTransaction.delete({ where: { id: txs[0].id } });
    expect((await svc.listFichaFees(current, id))[0].inFinance).toBe(false);
    expect((await accept(id, f)).status).toBe(201);
  });

  it("resumen del mes de todas las fichas; art. 18 fuera y contado; archivada: ni altas, pero sí cobrar", async () => {
    const [a, b, lim] = [await ficha("E9 Mes A"), await ficha("E9 Mes B"), await ficha("E9 Limitada")];
    as("owner");
    await prisma.managedFee.deleteMany({ where: { coachId: U.owner } });
    const month = today.slice(0, 7);
    const start = D.dateOnly(`${month}-01`);
    const fa = await fee(a, { amount: "10" });
    await fee(b, { amount: "20" });
    await fee(b, { amount: "5", dueDate: D.toIsoDay(D.addDays(start, -1)) });
    await fee(b, { amount: "99", dueDate: D.toIsoDay(D.addDays(start, 40)) });
    const fl = await fee(lim, { amount: "1000" });
    await prisma.user.update({ where: { id: lim }, data: { processingRestrictedAt: new Date() } });
    await prisma.managedAthlete.update({ where: { userId: a }, data: { archivedAt: new Date() } });
    expect((await list.POST(req("POST", { concept: "x", amount: "1", dueDate: today }), ctx({ id: a }))).status).toBe(403);
    expect((await patch(a, fa, { status: "PAID" })).status).toBe(200);
    for (const r of [await list.GET(req("GET"), ctx({ id: lim })), await patch(lim, fl, { status: "PAID" })]) expect(r.status).toBe(403);
    const s = await svc.feesMonth(current, month);
    expect(s).toMatchObject({ paidCents: 1000, pendingCents: 2000, lateCents: 500, restricted: 1 });
    expect(s.paid[0]).toMatchObject({ alias: "E9 Mes A", draft: "Cuota · E9 enero" });
    as("other");
    expect(await svc.feesMonth(current, month)).toMatchObject({ paid: [], pending: [], late: [], restricted: 0 });
  });

  it("borrar la ficha borra sus cuotas y deja el ingreso; la exportación de la ficha las lleva", async () => {
    const id = await ficha("E9 Borra");
    as("owner");
    const f = await fee(id, { concept: "E9 borrable" });
    await patch(id, f, { status: "PAID" });
    expect((await accept(id, f, { description: "Cuota suelta" })).status).toBe(201);
    const { exportFicha, deleteFicha } = await import("./privacy-service");
    expect((await exportFicha(current, id)).fees).toEqual([expect.objectContaining({ concept: "E9 borrable", amountCents: 2550, status: "PAID" })]);
    await deleteFicha(current, id, "E9 Borra");
    expect(await prisma.managedFee.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.financialTransaction.count({ where: { userId: U.owner, description: "Cuota suelta" } })).toBe(1);
  });
});
