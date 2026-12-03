import "server-only";

import type { ChartInput, IsakChartPoint } from "@/lib/charts/build";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { listBiomarkers } from "@/lib/health/biomarker-service";
import { listBodyComposition } from "@/lib/health/isak-service";
import { entryNutrients } from "@/lib/nutrition/nutrients";
import { REPORT_SELECT } from "@/lib/nutrition/report-service";
import { prisma } from "@/lib/prisma";
import { dataKeyConfigured } from "@/lib/security/data-key";

/**
 * v3.4 NC5 · Datos de «Gráficos». **Solo de la dueña**: todo va filtrado por `userId` y no hay `athleteId`.
 * El ISAK (cifrado) solo se lee con la clave de cifrado configurada; si no, `isak = null` (y el panel lo dice).
 * Las métricas llevan 6 días de margen por delante para que la media de 7 días de la báscula no empiece coja.
 */
export async function chartsData(userId: string, from: string, to: string): Promise<ChartInput> {
  const lead = toIsoDay(addDays(dateOnly(from), -6));
  const [meals, metrics, records, bios, daily] = await Promise.all([
    prisma.macros.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: REPORT_SELECT }),
    prisma.recoveryMetrics.findMany({
      where: { userId, date: { gte: dateOnly(lead), lte: dateOnly(to) } },
      select: { date: true, sleepHours: true, hrvRmssdMs: true, hrvSdnnMs: true, restingHr: true, bodyWeightKg: true, bodyFatPct: true, leanMassKg: true, bodyCompSource: true, readinessScore: true, fatigue: true, stress: true, mood: true },
    }),
    dataKeyConfigured() ? listBodyComposition(userId) : Promise.resolve(null),
    dataKeyConfigured() ? listBiomarkers(userId, from, to) : Promise.resolve(null),
    // NC10 · series de Apple Salud (solo la dueña)
    prisma.healthDaily.findMany({
      where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } },
      select: { date: true, steps: true, hrAvg: true, hrMin: true, hrMax: true, tempC: true, respRate: true, spo2Avg: true, glucoseAvg: true, glucoseMin: true, glucoseMax: true, activeKcal: true, basalKcal: true },
    }),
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
    daily: daily.map((d) => ({ ...d, date: toIsoDay(d.date) })),
    biomarkers: bios ? bios.filter((b) => !b.archived || b.points.length).map(({ id, name, unit, kind, points }) => ({ id, name, unit, kind, points })) : null,
  };
}
