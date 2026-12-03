import "server-only";

import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { weeklySteps } from "@/lib/health/steps";
import { entryNutrients } from "@/lib/nutrition/nutrients";
import { prisma } from "@/lib/prisma";

import { advisorTips } from "./advisor-rules";
import { availabilityFor } from "./availability-service";
import { nutritionReport, REPORT_SELECT } from "./report-service";
import { directions, weekRanges, weeklyTrends } from "./trends";

/** NC11 · Consejos de los últimos 7 días. Solo de la dueña. La EA solo decide si hay aviso en pantalla. */
export async function advisorView(userId: string) {
  const end = toIsoDay(today());
  const report = await nutritionReport(userId, toIsoDay(addDays(dateOnly(end), -6)), end);
  const ea = await availabilityFor(userId, end).catch(() => null);
  const eaLow = !!ea && ea.result.ok && ea.result.status === "low";
  const tips = advisorTips({ days: report.days, logged: report.logged.length, missingRanges: report.missingRanges, avg: report.avg, rows: report.rows, eaLow });
  const steps = await weeklySteps(userId, dateOnly(report.from), dateOnly(report.to));
  return { report, tips, steps };
}

/** NC11 · Tendencia de 4 semanas. */
export async function trendsView(userId: string) {
  const end = toIsoDay(today());
  const ranges = weekRanges(end);
  const [rows, steps] = await Promise.all([
    prisma.macros.findMany({ where: { userId, date: { gte: dateOnly(ranges[0].from), lte: dateOnly(end) } }, select: REPORT_SELECT }),
    Promise.all(ranges.map((w) => weeklySteps(userId, dateOnly(w.from), dateOnly(w.to)))),
  ]);
  const weeks = weeklyTrends(
    rows.map((e) => ({ date: e.date, kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, fiberG: entryNutrients(e).fiber ?? null })),
    steps.map((s) => s?.avgPerDay ?? null),
    end,
  );
  return { weeks, direction: directions(weeks) };
}
