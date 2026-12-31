// v3.23 · Metas de ahorro con fecha y cuota mensual. Puro (sin BD ni zod: lo usan componentes de cliente).

export interface SavingsEntryLike {
  date: string; // YYYY-MM-DD
  amountCents: number; // negativo = retirada
}
export interface SavingsGoalLike {
  targetCents: number;
  dueOn: string;
  entries: SavingsEntryLike[];
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const firstOfMonth = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;

/**
 * Estado de una meta. La cuota cuenta el mes en curso y el de la fecha, y se calcula con lo ahorrado ANTES de este mes:
 * así no cambia al apuntar la aportación del mes. Vencida o cumplida, no hay cuota (`null`).
 */
export function savingsState(g: SavingsGoalLike, today: string) {
  const savedCents = g.entries.reduce((a, e) => a + e.amountCents, 0);
  const month = today.slice(0, 7);
  const thisMonthCents = g.entries.filter((e) => e.date.slice(0, 7) === month).reduce((a, e) => a + e.amountCents, 0);
  const remainingCents = Math.max(0, g.targetCents - savedCents);
  const status = remainingCents === 0 ? ("DONE" as const) : g.dueOn < today ? ("OVERDUE" as const) : ("ACTIVE" as const);
  const monthsLeft = status === "ACTIVE" ? monthIndex(g.dueOn) - monthIndex(today) + 1 : 0;
  const quotaCents = monthsLeft ? Math.ceil(Math.max(0, g.targetCents - (savedCents - thisMonthCents)) / monthsLeft) : null;
  return {
    savedCents,
    thisMonthCents,
    remainingCents,
    pct: Math.min(100, Math.max(0, Math.floor((savedCents / g.targetCents) * 100))),
    status,
    monthsLeft,
    quotaCents,
    pendingThisMonthCents: quotaCents == null ? 0 : Math.min(remainingCents, Math.max(0, quotaCents - thisMonthCents)),
  };
}

/** Cuotas que quedan hasta `to`: lo que falta de este mes (hoy) y una el día 1 de cada mes siguiente. Nunca suman más de lo que falta. */
export function savingsSchedule(g: SavingsGoalLike, today: string, to: string): Array<{ date: string; amountCents: number }> {
  const s = savingsState(g, today);
  if (s.status !== "ACTIVE" || s.quotaCents == null) return [];
  const out: Array<{ date: string; amountCents: number }> = [];
  let left = s.remainingCents;
  if (s.pendingThisMonthCents) {
    out.push({ date: today, amountCents: s.pendingThisMonthCents });
    left -= s.pendingThisMonthCents;
  }
  const last = monthIndex(g.dueOn);
  for (let m = monthIndex(today) + 1; m <= last && left > 0; m++) {
    const date = firstOfMonth(m);
    if (date > to) break;
    // Lo que falta, a partes iguales entre los meses que quedan
    const amountCents = Math.ceil(left / (last - m + 1));
    out.push({ date, amountCents });
    left -= amountCents;
  }
  return out;
}
