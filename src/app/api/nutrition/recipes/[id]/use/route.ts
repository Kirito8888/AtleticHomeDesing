import { z } from "zod";

import { ApiError, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { isoDate } from "@/lib/date-schema";
import { recipeMacros, recipeSchema } from "@/lib/nutrition/kitchen";
import { logRecipe } from "@/lib/nutrition/recipe-log";
import { mealTypeEnum } from "@/lib/nutrition/service";
import { prisma } from "@/lib/prisma";

/** Usar una receta: anotarla en un día (raciones) o guardarla como comida favorita. */
export const POST = route(async (req, ctx: RouteContext<"/api/nutrition/recipes/[id]/use">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(
    req,
    z.discriminatedUnion("as", [
      z.object({ as: z.literal("entry"), date: isoDate, mealType: mealTypeEnum, servings: z.number().min(0.25).max(10) }),
      z.object({ as: z.literal("favorite"), mealType: mealTypeEnum.nullish() }),
    ]),
  );
  const row = await prisma.recipe.findFirst({ where: { id, userId: user.id } });
  if (!row) throw new ApiError(404, "Receta no encontrada");
  const r = recipeSchema.parse({ name: row.name, servings: row.servings, items: row.items });
  const per = recipeMacros(r.items, r.servings).perServing;
  if (body.as === "entry") {
    await logRecipe(user.id, id, body.date, body.mealType, body.servings);
    return { ok: true };
  }
  await prisma.mealTemplate.upsert({
    where: { userId_name: { userId: user.id, name: r.name } },
    create: { userId: user.id, name: r.name, mealType: body.mealType ?? null, items: { create: [{ customName: r.name, quantityG: per.grams, kcal: per.kcal, proteinG: per.proteinG, carbsG: per.carbsG, fatG: per.fatG }] } },
    update: {},
  });
  return { ok: true };
});
