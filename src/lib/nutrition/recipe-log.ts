import "server-only";

import { ApiError } from "@/lib/api";
import { dateOnly } from "@/lib/dates";
import { recipeMacros, recipeSchema } from "@/lib/nutrition/kitchen";
import { prisma } from "@/lib/prisma";
import type { MealType } from "@/generated/prisma/enums";

/** Anota `servings` raciones de una receta de la usuaria en un día (compartido por «usar receta» y los recurrentes). */
export async function logRecipe(userId: string, recipeId: string, day: string, mealType: MealType, servings: number, extra: { eatenAt?: Date | null; clientKey?: string | null } = {}) {
  const row = await prisma.recipe.findFirst({ where: { id: recipeId, userId } });
  if (!row) throw new ApiError(404, "Receta no encontrada");
  const r = recipeSchema.parse({ name: row.name, servings: row.servings, items: row.items });
  const per = recipeMacros(r.items, r.servings).perServing;
  const k = servings;
  return prisma.macros.create({
    data: { userId, date: dateOnly(day), mealType, customName: r.name, quantityG: per.grams * k, kcal: per.kcal * k, proteinG: per.proteinG * k, carbsG: per.carbsG * k, fatG: per.fatG * k, eatenAt: extra.eatenAt ?? null, clientKey: extra.clientKey ?? null },
  });
}

/** kcal aproximadas de una receta por `servings` raciones (para el borrador). */
export async function recipeKcal(userId: string, recipeId: string, servings: number): Promise<number | null> {
  const row = await prisma.recipe.findFirst({ where: { id: recipeId, userId }, select: { name: true, servings: true, items: true } });
  if (!row) return null;
  const r = recipeSchema.safeParse(row);
  return r.success ? Math.round(recipeMacros(r.data.items, r.data.servings).perServing.kcal * servings) : null;
}
