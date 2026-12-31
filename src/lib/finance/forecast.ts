// v3.23 · Saldo previsto a 30, 60 y 90 días. Puro (sin BD ni zod).
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { nextOccurrence, type Period } from "@/lib/finance/ledger";
import { savingsSchedule, savingsState, type SavingsGoalLike } from "@/lib/finance/savings";

export const HORIZONS = [30, 60, 90] as const;
export type ForecastKind = "SUBSCRIPTION" | "TRIP" | "FEE";
export interface ForecastItem {
  date: string;
  label: string;
  kind: ForecastKind;
  amountCents: number; // lo que sale, en positivo
}

/** Próximo cobro real: las que se apuntan solas conservan su fecha; en las demás la fecha guardada no avanza y se salta lo pasado. */
export function effectiveNextCharge(s: { nextChargeDate: string; interval: Period; autoPost: boolean }, today: string): string {
  if (s.autoPost) return s.nextChargeDate;
  let d = dateOnly(s.nextChargeDate);
  const anchor = d.getUTCDate();
  while (toIsoDay(d) < today) d = nextOccurrence(d, s.interval, anchor);
  return toIsoDay(d);
}

export interface ForecastInput {
  balanceCents: number;
  today: string;
  subscriptions: Array<{ name: string; amountCents: number; interval: Period; nextChargeDate: string; autoPost: boolean }>;
  /** `leftCents`: presupuesto sin gastar. */
  trips: Array<{ name: string; startsOn: string; endsOn: string | null; leftCents: number }>;
  /** Cuotas pendientes de club. */
  fees: Array<{ concept: string; dueDate: string; amountCents: number }>;
  goals: SavingsGoalLike[];
}

/**
 * Parte del balance de hoy y resta lo que ya se sabe que sale. No adivina ingresos ni el gasto del día a día.
 * Lo atrasado (cuota vencida, cobro automático sin apuntar, viaje en curso) cuenta desde hoy.
 */
export function forecast(o: ForecastInput) {
  const base = dateOnly(o.today);
  const end = toIsoDay(addDays(base, HORIZONS[HORIZONS.length - 1]));
  const atLeastToday = (d: string) => (d < o.today ? o.today : d);
  const items: ForecastItem[] = [];

  for (const s of o.subscriptions) {
    let d = dateOnly(effectiveNextCharge(s, o.today));
    const anchor = dateOnly(s.nextChargeDate).getUTCDate();
    while (toIsoDay(d) <= end) {
      items.push({ date: atLeastToday(toIsoDay(d)), label: s.name, kind: "SUBSCRIPTION", amountCents: s.amountCents });
      d = nextOccurrence(d, s.interval, anchor);
    }
  }
  for (const t of o.trips) {
    if ((t.endsOn ?? t.startsOn) < o.today || t.leftCents <= 0) continue;
    const date = atLeastToday(t.startsOn);
    if (date <= end) items.push({ date, label: t.name, kind: "TRIP", amountCents: t.leftCents });
  }
  for (const f of o.fees) {
    const date = atLeastToday(f.dueDate);
    if (date <= end) items.push({ date, label: f.concept, kind: "FEE", amountCents: f.amountCents });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amountCents - a.amountCents);

  const saved = o.goals.reduce((a, g) => a + Math.max(0, savingsState(g, o.today).savedCents), 0);
  const points = HORIZONS.map((days) => {
    const date = toIsoDay(addDays(base, days));
    const due = items.filter((i) => i.date <= date);
    const sum = (k: ForecastKind) => due.filter((i) => i.kind === k).reduce((a, i) => a + i.amountCents, 0);
    const out = { subscriptions: sum("SUBSCRIPTION"), trips: sum("TRIP"), fees: sum("FEE") };
    const balanceCents = o.balanceCents - out.subscriptions - out.trips - out.fees;
    const quotas = o.goals.flatMap((g) => savingsSchedule(g, o.today, date)).reduce((a, q) => a + q.amountCents, 0);
    /** Lo que queda sin tocar las metas: menos lo ya ahorrado y las cuotas hasta esa fecha. */
    return { days, date, balanceCents, out, freeCents: o.goals.length ? balanceCents - saved - quotas : null };
  });
  return { points, items };
}
