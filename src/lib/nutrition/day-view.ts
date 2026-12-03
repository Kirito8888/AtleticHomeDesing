import "server-only";

import { fastingAccess } from "@/lib/nutrition/fasting-service";
import { draftsFor } from "@/lib/nutrition/recurring-service";
import { hydrationDay } from "@/lib/nutrition/hydration-service";
import { listMealTemplates, mealsOfPreviousDay } from "@/lib/nutrition/meal-templates";
import { recentFoods } from "@/lib/nutrition/recent-foods";
import { getDay } from "@/lib/nutrition/service";

/** Datos de `/nutrition` para un día (v2.11 B3 · O16): los usa la página y `GET /api/nutrition/day-view` para recargar solo la zona. */
export async function nutritionDayView(userId: string, date: string) {
  const [day, yesterday, favorites, water, recents, drafts, fasting] = await Promise.all([
    getDay(userId, date),
    mealsOfPreviousDay(userId, date),
    listMealTemplates(userId),
    hydrationDay(userId, date),
    recentFoods(userId),
    draftsFor(userId, date),
    fastingAccess(userId),
  ]);
  // v3.5 NC7 · `drafts` NO cuentan en ningún total; `fasting` solo dice si se ofrece el ayuno (mayores de 18)
  return { day, yesterday, favorites, water, recents, drafts, fasting: fasting === "ADULT" };
}
export type NutritionDayView = Awaited<ReturnType<typeof nutritionDayView>>;
