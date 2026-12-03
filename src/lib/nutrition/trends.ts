/**
 * NC11 · Tendencia de las últimas 4 semanas (bloques de 7 días de Madrid acabados en `to`). Puro, sin IA.
 * Media de una semana = suma / días con registro; semana sin registro = null (nunca 0). Dirección: primera frente a última
 * semana con dato, banda fija ±5 %; con menos de 2 semanas con dato = «sin datos».
 */
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";

export const WEEKS = 4;
export const STABLE_BAND_PCT = 5;

export type TrendEntry = { date: Date | string; kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number | null };
export type WeekStat = { from: string; to: string; logged: number; kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null; fiberG: number | null; steps: number | null };
export type Direction = "sube" | "baja" | "estable" | "sin datos";
export const METRICS = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "steps"] as const;
export type Metric = (typeof METRICS)[number];
export const METRIC_LABEL: Record<Metric, string> = { kcal: "Energía (kcal)", proteinG: "Proteínas (g)", carbsG: "Hidratos (g)", fatG: "Grasas (g)", fiberG: "Fibra (g)", steps: "Pasos" };

const iso = (d: Date | string) => (d instanceof Date ? toIsoDay(d) : String(d).slice(0, 10));
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Semanas de la más antigua a la más reciente; `steps[i]` = media de pasos de la semana i (null si no hay). */
export function weekRanges(to: string): Array<{ from: string; to: string }> {
  return Array.from({ length: WEEKS }, (_, i) => {
    const end = addDays(dateOnly(to), -7 * (WEEKS - 1 - i));
    return { from: toIsoDay(addDays(end, -6)), to: toIsoDay(end) };
  });
}

export function weeklyTrends(entries: TrendEntry[], steps: Array<number | null>, to: string): WeekStat[] {
  return weekRanges(to).map((w, i) => {
    const inWeek = entries.filter((e) => iso(e.date) >= w.from && iso(e.date) <= w.to);
    const days = new Set(inWeek.map((e) => iso(e.date)));
    const n = days.size;
    const sum = (f: (e: TrendEntry) => number) => inWeek.reduce((a, e) => a + f(e), 0);
    const fiberEntries = inWeek.filter((e) => e.fiberG != null);
    const fiberDays = new Set(fiberEntries.map((e) => iso(e.date))).size;
    return {
      ...w,
      logged: n,
      kcal: n ? Math.round(sum((e) => e.kcal) / n) : null,
      proteinG: n ? r1(sum((e) => e.proteinG) / n) : null,
      carbsG: n ? r1(sum((e) => e.carbsG) / n) : null,
      fatG: n ? r1(sum((e) => e.fatG) / n) : null,
      // fibra: sin dato en ninguna toma = null (no 0)
      fiberG: fiberDays ? r1(fiberEntries.reduce((a, e) => a + (e.fiberG ?? 0), 0) / fiberDays) : null,
      steps: steps[i] ?? null,
    };
  });
}

export function direction(values: Array<number | null>): Direction {
  const known = values.filter((v): v is number => v != null);
  if (known.length < 2) return "sin datos";
  const first = known[0];
  const last = known[known.length - 1];
  if (first === 0) return last === 0 ? "estable" : "sube";
  const pct = ((last - first) / first) * 100;
  return pct > STABLE_BAND_PCT ? "sube" : pct < -STABLE_BAND_PCT ? "baja" : "estable";
}

export function directions(weeks: WeekStat[]): Record<Metric, Direction> {
  return Object.fromEntries(METRICS.map((m) => [m, direction(weeks.map((w) => w[m]))])) as Record<Metric, Direction>;
}
