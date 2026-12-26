import "server-only";

import { type GlucoseUnit } from "@/lib/health/glucose";
import { glucoseForDay } from "@/lib/health/series-service";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";
import { dateOnly } from "@/lib/dates";
import { entryChecks, profileTagsOf } from "@/lib/nutrition/allergy-service";
import { appleEnergyForDays } from "@/lib/nutrition/energy-apple";
import { fastingAccess } from "@/lib/nutrition/fasting-service";
import { draftsFor } from "@/lib/nutrition/recurring-service";
import { hydrationDay } from "@/lib/nutrition/hydration-service";
import { listMealTemplates, mealsOfPreviousDay } from "@/lib/nutrition/meal-templates";
import { recentFoods } from "@/lib/nutrition/recent-foods";
import { getDay } from "@/lib/nutrition/service";

/** Datos de `/nutrition` para un día (v2.11 B3 · O16): los usa la página y `GET /api/nutrition/day-view` para recargar solo la zona. */
export async function nutritionDayView(userId: string, date: string) {
  const [day, yesterday, favorites, water, recents, drafts, fasting, sleepRow, glucose, appleEnergy, prefs, tags] = await Promise.all([
    getDay(userId, date),
    mealsOfPreviousDay(userId, date),
    listMealTemplates(userId),
    hydrationDay(userId, date),
    recentFoods(userId),
    draftsFor(userId, date),
    fastingAccess(userId),
    // NC10 · sueño del día (el de la noche que terminó ese día), glucosa del día y energía de Apple: solo de la dueña
    prisma.recoveryMetrics.findUnique({ where: { userId_date: { userId, date: dateOnly(date) } }, select: { sleepHours: true } }),
    glucoseForDay(userId, date),
    appleEnergyForDays(userId, [date]),
    getPrefs(userId),
    profileTagsOf(userId),
  ]);
  // v3.13.1 · avisar al copiar tomas. Va aparte de `getDay`: ese también lo lee la profesional, y las alergias no son suyas
  const allergens = await entryChecks(tags, day.entries);
  // v3.5 NC7 · `drafts` NO cuentan en ningún total; `fasting` solo dice si se ofrece el ayuno (mayores de 18)
  const ae = appleEnergy[0];
  return {
    day,
    allergens,
    yesterday,
    favorites,
    water,
    recents,
    drafts,
    fasting: fasting === "ADULT",
    sleepHours: sleepRow?.sleepHours ?? null,
    glucose,
    glucoseUnit: prefs.glucoseUnit as GlucoseUnit,
    glucoseTarget: prefs.glucoseTarget,
    appleEnergy: ae && ae.total != null ? ae : null,
  };
}
export type NutritionDayView = Awaited<ReturnType<typeof nutritionDayView>>;
