import "server-only";

import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { effectiveGoals, goalTargets, withGoals } from "@/lib/nutrition/nutrient-goals";
import { entryNutrients, foodNutrients, nutrientSummary } from "@/lib/nutrition/nutrients";
import { recentFoods } from "@/lib/nutrition/recent-foods";
import { type RichFood, richIn } from "@/lib/nutrition/rich-in";
import { REPORT_SELECT, nutritionReport } from "@/lib/nutrition/report-service";
import { allScores } from "@/lib/nutrition/scores";
import { type Candidate, type Gap, type Suggestion, suggestFor, todayGaps } from "@/lib/nutrition/suggestions";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";

export const SCORE_DAYS = [1, 7, 30] as const;

/** v3.4 NC6 · Puntuaciones del periodo y sugerencias para hoy. Solo de la dueña (filtra siempre por `userId`); sin IA. */
export async function nutritionScores(userId: string, daysRaw?: string) {
  const parsed = Number(daysRaw);
  const days = (SCORE_DAYS as readonly number[]).includes(parsed) ? parsed : 7;
  const end = toIsoDay(today());
  const start = toIsoDay(addDays(dateOnly(end), -(days - 1)));
  const report = await nutritionReport(userId, start, end);
  const scores = allScores(report.rows, report.avg, report.sex);

  // Sugerencias: lo comido hoy frente al mínimo de cada nutriente (solo lo que hoy trae dato).
  const [todayEntries, prefs] = await Promise.all([prisma.macros.findMany({ where: { userId, date: dateOnly(end) }, select: REPORT_SELECT }), getPrefs(userId)]);
  const goals = effectiveGoals(prefs.nutrientGoals, prefs.microTargets, report.sex);
  const todayRows = withGoals(nutrientSummary(todayEntries.map((e) => ({ date: e.date, nutrients: entryNutrients(e) })), goalTargets(goals)), goals);
  const { gaps, noDataToday } = todayGaps(todayEntries.length ? todayRows : []);

  const suggestions: Array<{ gap: Gap; items: Suggestion[]; catalog: RichFood[] }> = [];
  if (gaps.length) {
    const recents = await recentFoods(userId, { days: 30, limit: 40 });
    const ids = recents.flatMap((r) => (r.product ? [r.product.id] : []));
    const foods = ids.length ? await prisma.foodProduct.findMany({ where: { id: { in: ids }, OR: [{ ownerId: null }, { ownerId: userId }] }, omit: { raw: true } }) : [];
    const byId = new Map(foods.map((f) => [f.id, f]));
    const recentCands: Candidate[] = recents.flatMap((r) => {
      const f = r.product ? byId.get(r.product.id) : null;
      return f ? [{ foodId: f.id, name: f.name, per100: foodNutrients(f), grams: r.usualG, origin: "recent" as const }] : [];
    });
    for (const gap of gaps) {
      const rich = await richIn(userId, gap.key, "racion", 6);
      const catalogCands: Candidate[] = rich.flatMap((f) => (f.servingSizeG ? [{ foodId: f.id, name: f.name, per100: { [gap.key]: f.per100 }, grams: f.servingSizeG, origin: "catalog" as const }] : []));
      suggestions.push({ gap, items: suggestFor(gap, [...recentCands, ...catalogCands]), catalog: rich });
    }
  }
  return { days, from: start, to: end, report, scores, sex: report.sex, suggestions, noDataToday, eatenToday: todayEntries.length };
}
