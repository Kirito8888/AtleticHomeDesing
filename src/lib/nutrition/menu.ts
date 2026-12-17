/**
 * v3.6 NC13 · Menús de una profesional para una clienta (puro, sin BD).
 *
 * - **Borrador** (`MenuDraft`): lo que edita la profesional; referencias a sus recetas y alimentos (ids suyos o del catálogo).
 * - **Payload** (`MenuPayload`): la foto congelada al enviar. Una biblioteca de recetas y alimentos (clave = id de origen) y
 *   los días con referencias a ella. Sin códigos de barras, sin dueña, sin `foodId` de alimentos con dueña (solo catálogo común).
 * - Hasta que la clienta acepta no existe ningún `MealPlanEntry`. Se acepta entero o por días (índices desde 0).
 * - Sin dato = null en las macros: nunca 0 inventado (un alimento sin macros no existe: `foodPayload` exige los cuatro).
 */
import { z } from "zod";

import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";

import { PLAN_MEALS, type PlanMeal } from "./planning";
import { foodPayloadSchema, recipePayloadSchema } from "./share";
import { recipeMacros } from "./kitchen";

export const MENU_MAX_DAYS = 14;
export const MENU_MAX_ITEMS_PER_MEAL = 8;
/** Envíos de menús por profesional y 24 h (además del límite general de escrituras). */
export const MENUS_PER_DAY = 30;

const MEAL_KEYS = Object.keys(PLAN_MEALS) as [PlanMeal, ...PlanMeal[]];

export const draftItemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("RECIPE"), recipeId: z.string().min(1).max(60), servings: z.number().min(0.5).max(10).default(1) }),
  z.object({ kind: z.literal("FOOD"), foodId: z.string().min(1).max(60), grams: z.number().min(1).max(2000) }),
]);
export type DraftItem = z.infer<typeof draftItemSchema>;

const mealsShape = Object.fromEntries(MEAL_KEYS.map((m) => [m, z.array(draftItemSchema).max(MENU_MAX_ITEMS_PER_MEAL).optional()])) as Record<PlanMeal, z.ZodOptional<z.ZodArray<typeof draftItemSchema>>>;
export const draftDaySchema = z.object({ meals: z.object(mealsShape).strict() });
export const menuDraftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  note: z.string().trim().max(500).nullish(),
  days: z.array(draftDaySchema).min(1).max(MENU_MAX_DAYS),
});
export type MenuDraft = z.infer<typeof menuDraftSchema>;

// Payload congelado ---------------------------------------------------------------------------------------------
export const payloadItemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("RECIPE"), ref: z.string().min(1).max(60), servings: z.number().min(0.5).max(10) }),
  z.object({ kind: z.literal("FOOD"), ref: z.string().min(1).max(60), grams: z.number().min(1).max(2000) }),
]);
export type PayloadItem = z.infer<typeof payloadItemSchema>;
const payloadMealsShape = Object.fromEntries(MEAL_KEYS.map((m) => [m, z.array(payloadItemSchema).max(MENU_MAX_ITEMS_PER_MEAL).optional()])) as Record<PlanMeal, z.ZodOptional<z.ZodArray<typeof payloadItemSchema>>>;
export const menuPayloadSchema = z.object({
  recipes: z.record(z.string(), recipePayloadSchema),
  /** `common` = id del catálogo común (se enlaza, no se copia); null = alimento propio de la profesional (se copia). */
  foods: z.record(z.string(), z.object({ common: z.string().nullable(), food: foodPayloadSchema })),
  days: z.array(z.object({ meals: z.object(payloadMealsShape).strict() })).min(1).max(MENU_MAX_DAYS),
});
export type MenuPayload = z.infer<typeof menuPayloadSchema>;

export const acceptMenuSchema = z.object({
  /** Fecha del día 1 del menú; el día N cae en `startDate + N − 1`. */
  startDate: isoDate,
  /** Días a aceptar (índices desde 0). Sin él, todos los que falten. */
  days: z.array(z.number().int().min(0).max(MENU_MAX_DAYS - 1)).min(1).max(MENU_MAX_DAYS).optional(),
});

export const mealLabel = (m: PlanMeal) => PLAN_MEALS[m];

/** Recorre los elementos de un día en el orden de las comidas. */
export function dayItems(day: MenuPayload["days"][number]): Array<{ meal: PlanMeal; item: PayloadItem }> {
  return MEAL_KEYS.flatMap((meal) => (day.meals[meal] ?? []).map((item) => ({ meal, item })));
}

export type Macros4 = { kcal: number; proteinG: number; carbsG: number; fatG: number };

/** Macros de un elemento del payload (receta por raciones; alimento por gramos). */
export function itemMacros(p: MenuPayload, item: PayloadItem): Macros4 | null {
  if (item.kind === "RECIPE") {
    const r = p.recipes[item.ref];
    if (!r) return null;
    const per = recipeMacros(r.items, r.servings).perServing;
    return { kcal: per.kcal * item.servings, proteinG: per.proteinG * item.servings, carbsG: per.carbsG * item.servings, fatG: per.fatG * item.servings };
  }
  const f = p.foods[item.ref]?.food;
  if (!f) return null;
  const k = item.grams / 100;
  return { kcal: f.kcalPer100g * k, proteinG: f.proteinPer100g * k, carbsG: f.carbsPer100g * k, fatG: f.fatPer100g * k };
}

/** Macros de un día (redondeadas); `null` si el día no tiene ningún elemento calculable. */
export function menuDayMacros(p: MenuPayload, dayIdx: number): Macros4 | null {
  const day = p.days[dayIdx];
  if (!day) return null;
  const acc: Macros4 = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  let n = 0;
  for (const { item } of dayItems(day)) {
    const m = itemMacros(p, item);
    if (!m) continue;
    n++;
    acc.kcal += m.kcal;
    acc.proteinG += m.proteinG;
    acc.carbsG += m.carbsG;
    acc.fatG += m.fatG;
  }
  if (!n) return null;
  return { kcal: Math.round(acc.kcal), proteinG: Math.round(acc.proteinG), carbsG: Math.round(acc.carbsG), fatG: Math.round(acc.fatG) };
}

/** Nombre legible de un elemento del payload. */
export function itemName(p: MenuPayload, item: PayloadItem): string {
  return item.kind === "RECIPE" ? (p.recipes[item.ref]?.name ?? "Receta") : (p.foods[item.ref]?.food.name ?? "Alimento");
}

/** Fecha (AAAA-MM-DD) del día `idx` de un menú que empieza en `start`. */
export const menuDayDate = (start: string, idx: number) => toIsoDay(addDays(dateOnly(start), idx));

/** Estado tras aceptar: todos los días → ACCEPTED; algunos → PARTIAL. */
export function nextStatus(totalDays: number, accepted: number[]): "PARTIAL" | "ACCEPTED" | "SENT" {
  const n = new Set(accepted).size;
  if (n >= totalDays) return "ACCEPTED";
  return n > 0 ? "PARTIAL" : "SENT";
}

/** Días que se van a aplicar: los pedidos (o todos) que no estén ya aceptados y existan en el menú. */
export function daysToApply(totalDays: number, accepted: number[], requested?: number[]): number[] {
  const done = new Set(accepted);
  const want = requested ?? Array.from({ length: totalDays }, (_, i) => i);
  return [...new Set(want)].filter((i) => i >= 0 && i < totalDays && !done.has(i)).sort((a, b) => a - b);
}

/** Resumen corto para listas: «3 días · 5 recetas · 4 alimentos». */
export function menuSummary(p: MenuPayload): string {
  const items = p.days.flatMap(dayItems).map((x) => x.item);
  const r = items.filter((i) => i.kind === "RECIPE").length;
  const f = items.length - r;
  const parts = [`${p.days.length} ${p.days.length === 1 ? "día" : "días"}`];
  if (r) parts.push(`${r} ${r === 1 ? "receta" : "recetas"}`);
  if (f) parts.push(`${f} ${f === 1 ? "alimento" : "alimentos"}`);
  return parts.join(" · ");
}
