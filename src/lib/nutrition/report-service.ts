import "server-only";

import { dateOnly, toIsoDay, today } from "@/lib/dates";
import { entryNutrients } from "@/lib/nutrition/nutrients";
import { effectiveGoals } from "@/lib/nutrition/nutrient-goals";
import { buildReport, normalizeRange } from "@/lib/nutrition/report";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";

/** Columnas que lee `entryNutrients` (foto JSON + columnas antiguas) y los macros de la toma. */
export const REPORT_SELECT = { date: true, kcal: true, proteinG: true, carbsG: true, fatG: true, nutrients: true, fiberG: true, sugarsG: true, ironMg: true, calciumMg: true, vitDUg: true, b12Ug: true, magnesiumMg: true, sodiumMg: true, potassiumMg: true } as const;

/** v3.4 NC4 · Informe de un rango (por defecto los últimos 7 días). Solo de la dueña: filtra siempre por `userId`. */
export async function nutritionReport(userId: string, fromRaw?: string, toRaw?: string) {
  const { from, to, clipped } = normalizeRange(fromRaw, toRaw, toIsoDay(today()));
  const [entries, prefs, profile] = await Promise.all([
    prisma.macros.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: REPORT_SELECT }),
    getPrefs(userId),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { sex: true } }),
  ]);
  const goals = effectiveGoals(prefs.nutrientGoals, prefs.microTargets, profile?.sex);
  const report = buildReport(
    entries.map((e) => ({ date: e.date, kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, nutrients: entryNutrients(e) })),
    from,
    to,
    goals,
  );
  return { ...report, clipped, sex: profile?.sex ?? null, custom: prefs.nutrientGoals, legacy: prefs.microTargets };
}
