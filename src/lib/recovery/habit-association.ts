// v3.22 · Qué hábitos se asocian con la recuperación. Cálculo local y puro: sin IA (lo vigila FORBIDDEN).
// Un hábito marcado el día D se compara con lo registrado la mañana de D+1.

export const ASSOC_METRICS = [
  { key: "sleepHours", label: "Sueño esa noche", unit: "h" },
  { key: "hrvRmssdMs", label: "VFC al despertar", unit: "ms" },
  { key: "restingHr", label: "Pulso en reposo", unit: "lpm" },
  { key: "readinessScore", label: "Readiness", unit: "/100" },
] as const;

export type AssocMetric = (typeof ASSOC_METRICS)[number]["key"];
export type DayMetrics = Partial<Record<AssocMetric, number | null>>;

/** Convención estadística (no es un umbral personal): por debajo de media desviación típica no se distingue del ruido. */
export const MIN_EFFECT = 0.5;
export const WINDOW_DAYS = 180;

export interface MetricAssociation {
  key: AssocMetric;
  withN: number;
  withoutN: number;
  withMean: number | null;
  withoutMean: number | null;
  verdict: "insufficient" | "none" | "higher" | "lower";
}

const DAY_MS = 86_400_000;
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const squares = (xs: number[], m: number) => xs.reduce((a, x) => a + (x - m) ** 2, 0);

/**
 * `since` = primer día en que el hábito existía. Un día sin marcar cuenta como no hecho; el día sin
 * registro de la mañana siguiente no cuenta en ningún grupo (nunca 0).
 */
export function associate(since: string, done: ReadonlySet<string>, metrics: ReadonlyMap<string, DayMetrics>, today: string, minDays: number): MetricAssociation[] {
  const from = shift(today, -WINDOW_DAYS);
  const start = since > from ? since : from;
  return ASSOC_METRICS.map(({ key }) => {
    const yes: number[] = [];
    const no: number[] = [];
    for (let d = start; d < today; d = shift(d, 1)) {
      const v = metrics.get(shift(d, 1))?.[key];
      if (v != null) (done.has(d) ? yes : no).push(v);
    }
    const base = { key, withN: yes.length, withoutN: no.length };
    if (yes.length < minDays || no.length < minDays) return { ...base, withMean: null, withoutMean: null, verdict: "insufficient" as const };
    const a = mean(yes);
    const b = mean(no);
    const sd = Math.sqrt((squares(yes, a) + squares(no, b)) / (yes.length + no.length - 2));
    const diff = a - b;
    const clear = Math.abs(diff) > 1e-9 && (sd < 1e-9 || Math.abs(diff) / sd >= MIN_EFFECT);
    return { ...base, withMean: a, withoutMean: b, verdict: !clear ? ("none" as const) : diff > 0 ? ("higher" as const) : ("lower" as const) };
  });
}
