// v3.23 · Metas de ahorro, saldo previsto, patrimonio, suscripciones detectadas y gastos compartidos (puro).
import { describe, expect, it } from "vitest";

import { centsToEuros, eurosToCents } from "@/components/finance/euros";

import { type Charge, detectSubscriptions } from "./detect-subs";
import { effectiveNextCharge, forecast } from "./forecast";
import { netWorthSeries } from "./net-worth";
import { savingsSchedule, savingsState } from "./savings";
import { equalShares, settleUp, splitBalances } from "./split";

const T = "2026-12-31";

describe("importes escritos a mano", () => {
  it("lee coma, punto y miles; nada válido es null, nunca 0", () => {
    expect(["12,50", "12.5", "1.200", "1.200,50", " 7 € "].map(eurosToCents)).toEqual([1250, 1250, 120000, 120050, 700]);
    expect(["", "0", "abc", "-5", "1,234", "1e3"].map(eurosToCents)).toEqual([null, null, null, null, null, null]);
  });
  it("lo que se propone en un campo se vuelve a leer igual", () => {
    for (const c of [1, 99, 100, 1250, 123456, 1234500, 100000000]) expect(eurosToCents(centsToEuros(c)), String(c)).toBe(c);
  });
});

describe("metas de ahorro", () => {
  const goal = { targetCents: 60000, dueOn: "2027-03-15", entries: [{ date: "2026-11-10", amountCents: 20000 }] };
  it("cuota = lo que falta entre los meses, contando este y el de la fecha", () => {
    expect(savingsState(goal, T)).toMatchObject({ savedCents: 20000, remainingCents: 40000, monthsLeft: 4, quotaCents: 10000, pendingThisMonthCents: 10000, pct: 33, status: "ACTIVE" });
  });
  it("apuntar la aportación del mes no cambia la cuota de ese mes", () => {
    const g = { ...goal, entries: [...goal.entries, { date: "2026-12-02", amountCents: 6000 }] };
    expect(savingsState(g, T)).toMatchObject({ quotaCents: 10000, pendingThisMonthCents: 4000 });
    expect(savingsState({ ...g, entries: [...g.entries, { date: T, amountCents: 9000 }] }, T).pendingThisMonthCents).toBe(0);
  });
  it("cumplida o vencida no tiene cuota", () => {
    expect(savingsState({ ...goal, targetCents: 20000 }, T)).toMatchObject({ status: "DONE", quotaCents: null, pct: 100, pendingThisMonthCents: 0 });
    expect(savingsState({ ...goal, dueOn: "2026-12-30" }, T)).toMatchObject({ status: "OVERDUE", quotaCents: null, monthsLeft: 0 });
    expect(savingsState({ ...goal, dueOn: T }, T)).toMatchObject({ status: "ACTIVE", monthsLeft: 1, quotaCents: 40000 });
  });
  it("99,9 % no se redondea a 100", () => {
    expect(savingsState({ targetCents: 100000, dueOn: "2027-01-31", entries: [{ date: "2026-10-01", amountCents: 99950 }] }, T).pct).toBe(99);
  });
  it("el calendario de cuotas suma justo lo que falta y se corta en la fecha pedida", () => {
    const all = savingsSchedule({ ...goal, targetCents: 60001 }, T, "2027-12-31");
    expect(all.map((x) => x.date)).toEqual([T, "2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(all.reduce((a, x) => a + x.amountCents, 0)).toBe(40001);
    expect(savingsSchedule(goal, T, "2027-01-30")).toHaveLength(2);
    expect(savingsSchedule({ ...goal, dueOn: "2026-12-30" }, T, "2027-12-31")).toEqual([]);
  });
});

describe("saldo previsto", () => {
  const base = { balanceCents: 100000, today: T, subscriptions: [], trips: [], fees: [], goals: [] };
  const sub = { name: "Gimnasio", amountCents: 3000, interval: "MONTHLY" as const, nextChargeDate: "2027-01-31", autoPost: false };
  it("sin nada previsto, el saldo no cambia y no se inventan metas", () => {
    expect(forecast(base).points).toEqual([30, 60, 90].map((days, i) => ({ days, date: ["2027-01-30", "2027-03-01", "2027-03-31"][i], balanceCents: 100000, out: { subscriptions: 0, trips: 0, fees: 0 }, freeCents: null })));
  });
  it("suscripción mensual del día 31: en febrero el 28 y vuelve al 31", () => {
    const f = forecast({ ...base, subscriptions: [sub] });
    expect(f.items.map((i) => i.date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(f.points.map((p) => p.balanceCents)).toEqual([100000, 94000, 91000]);
  });
  it("fecha pasada: la manual salta a la siguiente; la automática sin apuntar cuenta desde hoy", () => {
    const old = { ...sub, nextChargeDate: "2026-10-15" };
    expect(effectiveNextCharge(old, T)).toBe("2027-01-15");
    expect(effectiveNextCharge({ ...old, autoPost: true }, T)).toBe("2026-10-15");
    // 15/10, 15/11 y 15/12 sin apuntar + enero, febrero y marzo
    expect(forecast({ ...base, subscriptions: [{ ...old, autoPost: true }] }).points.map((p) => p.out.subscriptions)).toEqual([12000, 15000, 18000]);
  });
  it("viajes: lo que queda del presupuesto; el terminado no cuenta y el que está en curso, desde hoy", () => {
    const f = forecast({ ...base, trips: [{ name: "León", startsOn: "2027-02-10", endsOn: "2027-02-12", leftCents: 20000 }, { name: "Pasado", startsOn: "2026-12-01", endsOn: null, leftCents: 9000 }, { name: "Ahora", startsOn: "2026-12-29", endsOn: "2027-01-02", leftCents: 500 }, { name: "Gastado", startsOn: "2027-01-10", endsOn: null, leftCents: -100 }] });
    expect(f.points.map((p) => p.out.trips)).toEqual([500, 20500, 20500]);
  });
  it("cuotas de club: la vencida sigue pendiente", () => {
    expect(forecast({ ...base, fees: [{ concept: "Club: enero", dueDate: "2026-12-01", amountCents: 2500 }, { concept: "Club: marzo", dueDate: "2027-03-05", amountCents: 2500 }] }).points.map((p) => p.out.fees)).toEqual([2500, 2500, 5000]);
  });
  it("con metas, dice lo que queda sin tocar lo ahorrado ni las cuotas", () => {
    const goals = [{ targetCents: 60000, dueOn: "2027-03-15", entries: [{ date: "2026-11-10", amountCents: 20000 }] }];
    expect(forecast({ ...base, goals }).points.map((p) => p.freeCents)).toEqual([60000, 40000, 40000]);
  });
});

describe("patrimonio mensual", () => {
  it("acumula, rellena los meses sin movimientos y empieza en el primer dato", () => {
    const rows = netWorthSeries([{ month: "2026-10", type: "ASSET", cents: 1000 }, { month: "2026-12", type: "LIABILITY", cents: -300 }, { month: "2027-02", type: "ASSET", cents: 5 }], "2026-12", 12);
    expect(rows).toEqual([
      { month: "2026-10", assetsCents: 1000, debtsCents: 0, netCents: 1000 },
      { month: "2026-11", assetsCents: 1000, debtsCents: 0, netCents: 1000 },
      { month: "2026-12", assetsCents: 1000, debtsCents: -300, netCents: 700 },
    ]);
  });
  it("sin apuntes no hay serie; con más meses, los últimos conservan lo anterior", () => {
    expect(netWorthSeries([], "2026-12", 12)).toEqual([]);
    expect(netWorthSeries([{ month: "2025-01", type: "ASSET", cents: 700 }], "2026-12", 2).map((r) => [r.month, r.netCents])).toEqual([["2026-11", 700], ["2026-12", 700]]);
  });
});

describe("suscripciones detectadas", () => {
  const c = (date: string, description: string, amountCents: number): Charge => ({ date, description, amountCents, accountId: "a", categoryId: null });
  const monthly = (d: string, a: number, day = "05") => ["2026-10", "2026-11", "2026-12"].map((m) => c(`${m}-${day}`, d, a));
  const run = (x: Charge[], subs: Array<{ name: string; amountCents: number }> = [], no: string[] = []) => detectSubscriptions(x, subs, no, T);
  it("tres cobros mensuales → propuesta con el siguiente cobro", () => {
    expect(run(monthly("COMPRA TARJ. 1234 NETFLIX.COM", 1299))).toEqual([{ key: "netflix com", name: "Netflix Com", amountCents: 1299, interval: "MONTHLY", lastDate: "2026-12-05", nextDate: "2027-01-05", count: 3, accountId: "a", categoryId: null }]);
  });
  it("una subida de precio no la rompe y se propone el último importe", () => {
    const x = monthly("Spotify", 1099);
    x[2].amountCents = 1199;
    expect(run(x)).toMatchObject([{ amountCents: 1199, count: 3 }]);
  });
  it("no propone: dos cobros, ritmo irregular, compras semanales de importe distinto ni lo que ya no se cobra", () => {
    expect(run(monthly("Netflix", 1299).slice(1))).toEqual([]);
    expect(run([c("2026-10-02", "Zara", 3000), c("2026-10-20", "Zara", 3000), c("2026-12-20", "Zara", 3000)])).toEqual([]);
    expect(run(["05", "12", "19", "26"].map((d, i) => c(`2026-12-${d}`, "Mercadona", 4000 + i * 900)))).toEqual([]);
    expect(run(["2026-04", "2026-05", "2026-06"].map((m) => c(`${m}-05`, "Netflix", 1299)))).toEqual([]);
  });
  it("semanal, trimestral y anual", () => {
    expect(run(["05", "12", "19", "26"].map((d) => c(`2026-12-${d}`, "Clases Piscina", 1000)))).toMatchObject([{ interval: "WEEKLY", nextDate: "2027-01-02" }]);
    expect(run(["2026-05-10", "2026-08-10", "2026-11-10"].map((d) => c(d, "Aguas Municipales", 4000)))).toMatchObject([{ interval: "QUARTERLY", nextDate: "2027-02-10" }]);
    expect(run(["2025-06-01", "2026-06-02"].map((d) => c(d, "Dominio Web", 1200)))).toMatchObject([{ interval: "YEARLY", nextDate: "2027-06-02" }]);
  });
  it("dos suscripciones del mismo comercio salen por separado, y descartar una no quita la otra", () => {
    const two = [...monthly("Apple Bill", 99, "03"), ...monthly("Apple Bill", 999, "15")];
    expect(run(two).map((d) => d.key)).toEqual(["apple bill|10", "apple bill|1"]);
    expect(run(two, [], ["apple bill|10"]).map((d) => d.key)).toEqual(["apple bill|1"]);
    expect(run(two, [{ name: "Apple", amountCents: 999 }]).map((d) => d.amountCents)).toEqual([99]);
  });
  it("no repite las que ya tienes ni las descartadas", () => {
    expect(run(monthly("NETFLIX.COM", 1299), [{ name: "Netflix", amountCents: 1299 }])).toEqual([]);
    expect(run(monthly("NETFLIX.COM", 1299), [], ["netflix com"])).toEqual([]);
  });
});

describe("gastos compartidos", () => {
  it("el reparto suma siempre el total", () => {
    expect(equalShares(1000, ["a", "b", "c"]).map((s) => s.amountCents)).toEqual([334, 333, 333]);
    expect(equalShares(2, ["a", "b", "c"])).toEqual([{ memberId: "a", amountCents: 1 }, { memberId: "b", amountCents: 1 }]);
    expect(equalShares(100, [])).toEqual([]);
  });
  it("saldos y pagos: después de pagar, en paz", () => {
    const ids = ["yo", "ana", "luis"];
    const moves = [
      { paidById: "yo", amountCents: 9000, shares: equalShares(9000, ids) },
      { paidById: "ana", amountCents: 3000, shares: equalShares(3000, ["yo", "luis"]) },
    ];
    const b = splitBalances(ids, moves);
    expect([...b]).toEqual([["yo", 4500], ["ana", 0], ["luis", -4500]]);
    const debts = settleUp(b);
    expect(debts).toEqual([{ fromId: "luis", toId: "yo", amountCents: 4500 }]);
    const paid = splitBalances(ids, [...moves, ...debts.map((d) => ({ paidById: d.fromId, amountCents: d.amountCents, shares: [{ memberId: d.toId, amountCents: d.amountCents }] }))]);
    expect(settleUp(paid)).toEqual([]);
  });
  it("como mucho personas − 1 pagos", () => {
    const b = new Map([["a", 700], ["b", 300], ["c", -400], ["d", -350], ["e", -250]]);
    const debts = settleUp(b);
    expect(debts.length).toBeLessThanOrEqual(4);
    expect(debts.reduce((s, d) => s + d.amountCents, 0)).toBe(1000);
  });
});
