import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";

import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { type AllergenCheck, warningText } from "@/lib/nutrition/allergens";
import { checkFoodIds, checkRecipes, groupWarning, profileTagsOf } from "@/lib/nutrition/allergy-service";
import { eatenAtFromTime } from "@/lib/nutrition/entry-time";
import { applyMealTemplate } from "@/lib/nutrition/meal-templates";
import { logRecipe, recipeKcal } from "@/lib/nutrition/recipe-log";
import { describeRule, occursOn, type RecurringCreate, type recurringPatchSchema, type RecurringRule } from "@/lib/nutrition/recurring";
import { createEntry } from "@/lib/nutrition/service";
import { prisma } from "@/lib/prisma";

const MAX_RULES = 30;

const include = {
  foodProduct: { select: { name: true, brand: true, kcalPer100g: true } },
  mealTemplate: { select: { name: true, items: { select: { kcal: true, foodProductId: true } } } },
  recipe: { select: { id: true, name: true, items: true } },
} as const;
type Row = Prisma.RecurringItemGetPayload<{ include: typeof include }>;

const ruleOf = (r: Row): RecurringRule => ({ repeat: r.repeat, weekdays: r.weekdays, everyN: r.everyN, startDate: toIsoDay(r.startDate), endDate: r.endDate ? toIsoDay(r.endDate) : null });
const nameOf = (r: Row) => r.foodProduct?.name ?? r.mealTemplate?.name ?? r.recipe?.name ?? "Elemento";

/** v3.10.3 · NC14: aviso de alérgenos de cada regla con la lista de la dueña (id de regla → texto). Se calcula al leer. */
async function warningsOf(userId: string, rows: Row[]) {
  const out = new Map<string, string | null>();
  const tags = await profileTagsOf(userId);
  if (!tags.length) return out;
  const foodIds = rows.flatMap((r) => [r.foodProductId, ...(r.mealTemplate?.items.map((i) => i.foodProductId) ?? [])]).filter((x): x is string => Boolean(x));
  const [byFood, byRecipe] = await Promise.all([checkFoodIds(tags, foodIds), checkRecipes(tags, rows.flatMap((r) => (r.recipe ? [r.recipe] : [])))]);
  const text = (c: AllergenCheck | undefined) => (c ? warningText(c) : null);
  for (const r of rows) {
    if (r.kind === "FOOD") out.set(r.id, r.foodProductId ? text(byFood.get(r.foodProductId)) : null);
    else if (r.kind === "MEAL") out.set(r.id, groupWarning(tags, r.mealTemplate?.items.map((i) => i.foodProductId) ?? [], byFood));
    else out.set(r.id, r.recipe ? text(byRecipe.get(r.recipe.id)) : null);
  }
  return out;
}

async function view(userId: string, r: Row, warning: string | null = null) {
  let kcal: number | null = null;
  if (r.kind === "FOOD" && r.foodProduct && r.quantityG) kcal = Math.round(((r.foodProduct.kcalPer100g ?? 0) * r.quantityG) / 100);
  else if (r.kind === "MEAL" && r.mealTemplate) kcal = Math.round(r.mealTemplate.items.reduce((a, i) => a + i.kcal, 0));
  else if (r.kind === "RECIPE" && r.recipeId) kcal = await recipeKcal(userId, r.recipeId, r.servings ?? 1);
  return {
    id: r.id, kind: r.kind, name: nameOf(r), mealType: r.mealType, time: r.time, quantityG: r.quantityG, servings: r.servings,
    repeat: r.repeat, weekdays: r.weekdays, everyN: r.everyN, startDate: toIsoDay(r.startDate), endDate: r.endDate ? toIsoDay(r.endDate) : null,
    active: r.active, description: describeRule(ruleOf(r)), kcal, warning,
  };
}

export async function listRecurring(userId: string) {
  const rows = await prisma.recurringItem.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, include });
  const warnings = await warningsOf(userId, rows);
  return Promise.all(rows.map((r) => view(userId, r, warnings.get(r.id) ?? null)));
}

export async function createRecurring(userId: string, input: RecurringCreate) {
  if ((await prisma.recurringItem.count({ where: { userId } })) >= MAX_RULES) throw new ApiError(400, `Máximo ${MAX_RULES} elementos recurrentes`);
  // el alimento, la comida o la receta tienen que ser de la usuaria (o del catálogo común)
  if (input.kind === "FOOD") {
    const f = await prisma.foodProduct.findFirst({ where: { id: input.foodProductId, OR: [{ ownerId: null }, { ownerId: userId }] }, select: { id: true } });
    if (!f) throw new ApiError(404, "Alimento no encontrado");
  } else if (input.kind === "MEAL") {
    if (!(await prisma.mealTemplate.findFirst({ where: { id: input.mealTemplateId, userId }, select: { id: true } }))) throw new ApiError(404, "Comida favorita no encontrada");
  } else if (!(await prisma.recipe.findFirst({ where: { id: input.recipeId, userId }, select: { id: true } }))) throw new ApiError(404, "Receta no encontrada");
  const row = await prisma.recurringItem.create({
    data: {
      userId, kind: input.kind, mealType: input.mealType, time: input.time ?? null, repeat: input.repeat,
      weekdays: input.repeat === "WEEKDAYS" ? [...new Set(input.weekdays)].sort() : [], everyN: input.repeat === "EVERY_N" ? input.everyN : null,
      startDate: dateOnly(input.startDate), endDate: input.endDate ? dateOnly(input.endDate) : null,
      foodProductId: input.kind === "FOOD" ? input.foodProductId : null, quantityG: input.kind === "FOOD" ? input.quantityG : null,
      mealTemplateId: input.kind === "MEAL" ? input.mealTemplateId : null,
      recipeId: input.kind === "RECIPE" ? input.recipeId : null, servings: input.kind === "RECIPE" ? input.servings : null,
    },
    include,
  });
  return view(userId, row, (await warningsOf(userId, [row])).get(row.id) ?? null);
}

export async function patchRecurring(userId: string, id: string, p: z.infer<typeof recurringPatchSchema>) {
  const own = await prisma.recurringItem.findFirst({ where: { id, userId }, select: { id: true, startDate: true } });
  if (!own) throw new ApiError(404, "Elemento recurrente no encontrado");
  if (p.endDate && dateOnly(p.endDate) < own.startDate) throw new ApiError(400, "El fin no puede ser anterior al inicio");
  const row = await prisma.recurringItem.update({
    where: { id },
    data: { ...(p.active !== undefined ? { active: p.active } : {}), ...(p.endDate !== undefined ? { endDate: p.endDate ? dateOnly(p.endDate) : null } : {}), ...(p.time !== undefined ? { time: p.time } : {}), ...(p.mealType ? { mealType: p.mealType } : {}) },
    include,
  });
  return view(userId, row, (await warningsOf(userId, [row])).get(row.id) ?? null);
}

export async function deleteRecurring(userId: string, id: string) {
  const { count } = await prisma.recurringItem.deleteMany({ where: { id, userId } });
  if (!count) throw new ApiError(404, "Elemento recurrente no encontrado");
}

/** Borradores de un día de Madrid: reglas activas que tocan y que aún no se han anotado ni omitido. NO escriben nada ni cuentan en ningún total. */
export async function draftsFor(userId: string, day: string) {
  const rows = await prisma.recurringItem.findMany({ where: { userId, active: true, startDate: { lte: dateOnly(day) } }, include, orderBy: { createdAt: "asc" } });
  const due = rows.filter((r) => occursOn(ruleOf(r), day));
  if (!due.length) return [];
  const done = await prisma.recurringOccurrence.findMany({ where: { userId, date: dateOnly(day), itemId: { in: due.map((r) => r.id) } }, select: { itemId: true } });
  const skip = new Set(done.map((d) => d.itemId));
  const pending = due.filter((r) => !skip.has(r.id));
  const warnings = await warningsOf(userId, pending);
  return Promise.all(pending.map((r) => view(userId, r, warnings.get(r.id) ?? null)));
}
export type RecurringDraft = Awaited<ReturnType<typeof draftsFor>>[number];

/** «Anotar» o «Hoy no»: idempotente (la ocurrencia es única por regla y día; un reenvío no duplica). */
export async function resolveDraft(userId: string, id: string, day: string, action: "log" | "skip") {
  const r = await prisma.recurringItem.findFirst({ where: { id, userId }, include });
  if (!r) throw new ApiError(404, "Elemento recurrente no encontrado");
  if (!occursOn(ruleOf(r), day)) throw new ApiError(409, "Ese día no le toca");
  let claimedId: string;
  try {
    claimedId = (await prisma.recurringOccurrence.create({ data: { itemId: id, userId, date: dateOnly(day), outcome: action === "log" ? "LOGGED" : "SKIPPED" }, select: { id: true } })).id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: true, already: true };
    throw err;
  }
  if (action === "skip") return { ok: true, already: false };
  const eatenAt = r.time ? eatenAtFromTime(day, r.time) : null;
  try {
    if (r.kind === "FOOD") await createEntry(userId, { date: day, mealType: r.mealType, foodProductId: r.foodProductId!, quantityG: r.quantityG!, clientKey: `rec:${id}:${day}`, eatenAt: eatenAt ?? undefined });
    else if (r.kind === "MEAL") await applyMealTemplate(userId, r.mealTemplateId!, day, r.mealType);
    else await logRecipe(userId, r.recipeId!, day, r.mealType, r.servings ?? 1, { eatenAt, clientKey: `rec:${id}:${day}` });
  } catch (err) {
    await prisma.recurringOccurrence.delete({ where: { id: claimedId } }).catch(() => null);
    throw err;
  }
  return { ok: true, already: false };
}
