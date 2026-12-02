/**
 * v3.4 NC4 · Informe de nutrición de un rango de fechas (los últimos 7 días por defecto, o cualquier rango del historial).
 *
 * Reglas:
 * - **Media = suma / días con registro.** Los días sin ninguna toma no cuentan en la media y se nombran (comprimidos en
 *   tramos seguidos), para que no se lean como «0».
 * - Un nutriente que no trae ninguna toma del rango sale con media `null` («sin datos», nunca 0).
 * - Los nutrientes se comparan con su objetivo efectivo (mín./máx., `nutrient-goals.ts`); energía y macros solo dan la
 *   media (su objetivo cambia cada día y ya se ve en el diario).
 * Módulo puro y determinista, sin IA. Solo para la dueña.
 */
import { addDays, dateOnly, diffDays, toIsoDay } from "@/lib/dates";
import { formatDate } from "@/lib/format";

import { type EffectiveGoal, type GoalRow, goalTargets, withGoals } from "./nutrient-goals";
import { type NutrientKey, type NutrientMap, nutrientSummary } from "./nutrients";

/** Tope del rango del historial (unos 10 años). */
export const MAX_RANGE_DAYS = 3660;
/** Hasta este número de días la tabla va por día; por encima, por mes. */
export const DAILY_TABLE_MAX = 62;

export type ReportEntry = { date: Date | string; kcal: number; proteinG: number; carbsG: number; fatG: number; nutrients: NutrientMap };

export type Totals = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export type ReportPeriod = { key: string; label: string; days: number; logged: number; avg: Totals | null };

export type NutritionReport = {
  from: string;
  to: string;
  days: number;
  logged: string[];
  missing: string[];
  missingRanges: string[];
  entries: number;
  avg: Totals | null;
  rows: GoalRow[];
  table: { by: "day" | "month"; periods: ReportPeriod[] };
};

const iso = (d: Date | string) => (d instanceof Date ? toIsoDay(d) : String(d).slice(0, 10));
const r1 = (n: number) => Math.round(n * 10) / 10;

/** «lun 30/11». */
export function dayLabel(day: string): string {
  return `${formatDate(day, { weekday: "short" }).replace(".", "")} ${formatDate(day, { day: "numeric", month: "numeric" })}`;
}

/** Días seguidos → tramos legibles: «lun 2/11 – mié 4/11», «vie 6/11». */
export function compressDays(days: string[]): string[] {
  const sorted = [...days].sort();
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i <= sorted.length; i++) {
    if (i < sorted.length && diffDays(dateOnly(sorted[i]), dateOnly(sorted[i - 1])) === 1) continue;
    const a = sorted[start];
    const b = sorted[i - 1];
    if (a) out.push(a === b ? dayLabel(a) : `${dayLabel(a)} – ${dayLabel(b)}`);
    start = i;
  }
  return out;
}

/** Todos los días del rango (ambos incluidos). */
export function rangeDays(from: string, to: string): string[] {
  const n = diffDays(dateOnly(to), dateOnly(from)) + 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => toIsoDay(addDays(dateOnly(from), i)));
}

function average(entries: ReportEntry[], logged: number): Totals | null {
  if (!logged) return null;
  const sum = entries.reduce((a, e) => ({ kcal: a.kcal + e.kcal, proteinG: a.proteinG + e.proteinG, carbsG: a.carbsG + e.carbsG, fatG: a.fatG + e.fatG }), { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  return { kcal: Math.round(sum.kcal / logged), proteinG: r1(sum.proteinG / logged), carbsG: r1(sum.carbsG / logged), fatG: r1(sum.fatG / logged) };
}

export function buildReport(entries: ReportEntry[], from: string, to: string, goals: Record<NutrientKey, EffectiveGoal>): NutritionReport {
  const all = rangeDays(from, to);
  const inRange = entries.filter((e) => iso(e.date) >= from && iso(e.date) <= to);
  const byDay = new Map<string, ReportEntry[]>();
  for (const e of inRange) byDay.set(iso(e.date), [...(byDay.get(iso(e.date)) ?? []), e]);
  const logged = all.filter((d) => byDay.has(d));
  const missing = all.filter((d) => !byDay.has(d));
  const rows = withGoals(
    nutrientSummary(
      inRange.map((e) => ({ date: iso(e.date), nutrients: e.nutrients })),
      goalTargets(goals),
    ),
    goals,
  );

  const by = all.length <= DAILY_TABLE_MAX ? "day" : "month";
  const groups = new Map<string, string[]>();
  for (const d of all) {
    const k = by === "day" ? d : d.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  const periods: ReportPeriod[] = [...groups].map(([key, days]) => {
    const withData = days.filter((d) => byDay.has(d));
    return {
      key,
      label: by === "day" ? dayLabel(key) : formatDate(`${key}-01`, { month: "long", year: "numeric" }),
      days: days.length,
      logged: withData.length,
      avg: average(
        withData.flatMap((d) => byDay.get(d) ?? []),
        withData.length,
      ),
    };
  });

  return { from, to, days: all.length, logged, missing, missingRanges: compressDays(missing), entries: inRange.length, avg: average(inRange, logged.length), rows, table: { by, periods } };
}

/**
 * Rango pedido → rango válido: fechas ISO, `from ≤ to` (si no, se dan la vuelta), sin pasar de `today` y como mucho
 * `MAX_RANGE_DAYS` (si no, se recorta por el principio). Sin fechas: los últimos 7 días hasta hoy.
 */
export function normalizeRange(fromRaw: string | undefined, toRaw: string | undefined, today: string): { from: string; to: string; clipped: boolean } {
  const ok = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null);
  let to = ok(toRaw) ?? today;
  if (to > today) to = today;
  let from = ok(fromRaw) ?? toIsoDay(addDays(dateOnly(to), -6));
  if (from > to) [from, to] = [to, from];
  let clipped = false;
  if (diffDays(dateOnly(to), dateOnly(from)) + 1 > MAX_RANGE_DAYS) {
    from = toIsoDay(addDays(dateOnly(to), -(MAX_RANGE_DAYS - 1)));
    clipped = true;
  }
  return { from, to, clipped };
}
