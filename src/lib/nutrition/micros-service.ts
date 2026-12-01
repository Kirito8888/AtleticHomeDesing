import "server-only";

import { addDays, dateOnly, today } from "@/lib/dates";
import { entryNutrients, nutrientSummary, nutrientTargets } from "@/lib/nutrition/nutrients";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";

/** Columnas que lee `entryNutrients` (foto JSON + columnas antiguas). */
const NUTRIENT_SELECT = { date: true, nutrients: true, fiberG: true, sugarsG: true, ironMg: true, calciumMg: true, vitDUg: true, b12Ug: true, magnesiumMg: true, sodiumMg: true, potassiumMg: true } as const;

/** v1.10 / v3.4 NC1 · Media de todos los nutrientes de los últimos `days` días (con algo anotado) frente a los objetivos. */
export async function microsOverview(userId: string, days = 7) {
  const from = dateOnly(addDays(today(), -(days - 1)));
  const [entries, prefs, profile] = await Promise.all([
    prisma.macros.findMany({ where: { userId, date: { gte: from } }, select: NUTRIENT_SELECT }),
    getPrefs(userId),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { sex: true } }),
  ]);
  const targets = nutrientTargets(prefs.microTargets, profile?.sex);
  const rows = nutrientSummary(entries.map((e) => ({ date: e.date, nutrients: entryNutrients(e) })), targets);
  return { days, entries: entries.length, custom: prefs.microTargets, sex: profile?.sex ?? null, rows };
}
