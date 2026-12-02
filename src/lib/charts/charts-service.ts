import "server-only";

import type { ChartInput, IsakChartPoint } from "@/lib/charts/build";
import { MAX_RANGE_DAYS } from "@/lib/charts/series";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { listBodyComposition } from "@/lib/health/isak-service";
import { entryNutrients } from "@/lib/nutrition/nutrients";
import { REPORT_SELECT } from "@/lib/nutrition/report-service";
import { prisma } from "@/lib/prisma";
import { dataKeyConfigured } from "@/lib/security/data-key";

/** Rango válido: ISO, `from ≤ to`, sin pasar de `today` y como mucho `MAX_RANGE_DAYS` (se recorta por el principio). */
export function chartRange(fromRaw: string | undefined, toRaw: string | undefined, today: string, presetDays: number): { from: string; to: string; custom: boolean } {
  const ok = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null);
  const f = ok(fromRaw);
  const t = ok(toRaw);
  const custom = !!(f || t);
  let to = t ?? today;
  if (to > today) to = today;
  let from = f ?? toIsoDay(addDays(dateOnly(to), -(presetDays - 1)));
  if (from > to) [from, to] = [to, from];
  const min = toIsoDay(addDays(dateOnly(to), -(MAX_RANGE_DAYS - 1)));
  if (from < min) from = min;
  return { from, to, custom };
}

/**
 * v3.4 NC5 · Datos de «Gráficos». **Solo de la dueña**: todo va filtrado por `userId` y no hay `athleteId`.
 * El ISAK (cifrado) solo se lee con la clave de cifrado configurada; si no, `isak = null` (y el panel lo dice).
 * Las métricas llevan 6 días de margen por delante para que la media de 7 días de la báscula no empiece coja.
 */
export async function chartsData(userId: string, from: string, to: string): Promise<ChartInput> {
  const lead = toIsoDay(addDays(dateOnly(from), -6));
  const [meals, metrics, records] = await Promise.all([
    prisma.macros.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: REPORT_SELECT }),
    prisma.recoveryMetrics.findMany({
      where: { userId, date: { gte: dateOnly(lead), lte: dateOnly(to) } },
      select: { date: true, sleepHours: true, hrvRmssdMs: true, hrvSdnnMs: true, restingHr: true, bodyWeightKg: true, bodyFatPct: true, leanMassKg: true, bodyCompSource: true, readinessScore: true, fatigue: true, stress: true, mood: true },
    }),
    dataKeyConfigured() ? listBodyComposition(userId) : Promise.resolve(null),
  ]);
  const isak: IsakChartPoint[] | null = records
    ? records.map((r) => ({ date: r.date, fatPct: r.result.masses.fat.pct, leanKg: Math.round((r.input.weightKg - r.result.masses.fat.kg) * 10) / 10 }))
    : null;
  return {
    from,
    to,
    meals: meals.map((m) => ({ date: toIsoDay(m.date), kcal: m.kcal, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG, nutrients: entryNutrients(m) })),
    metrics: metrics.map((m) => ({ ...m, date: toIsoDay(m.date) })),
    isak,
  };
}
