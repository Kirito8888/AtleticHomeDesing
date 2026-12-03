/**
 * v3.6 NC12 · Compartir alimentos propios y recetas **solo por copia** (puro, sin BD).
 *
 * - La foto (`payload`) se toma al compartir y se sanea con una lista blanca: nombre, marca, macros por 100 g y nutrientes
 *   del catálogo (alimento); nombre, raciones e ingredientes (receta). **Nunca** el código de barras propio, la dueña, ids
 *   de alimentos propios ni nada de la diaria.
 * - En una receta, el `foodId` de un ingrediente solo se conserva si es del catálogo común (lo decide quien llama con
 *   `commonIds`); el de un alimento propio de quien comparte se quita (la destinataria no puede verlo).
 * - Enlace de un solo uso: 32 bytes aleatorios en base64url; en BD solo su sha256. Caduca entre 1 h y 7 días (48 h por defecto).
 */
import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import { recipeItemSchema, recipeSchema } from "./kitchen";
import { readFoodAllergens } from "./allergens";
import { type NutrientMap, sanitizeNutrients } from "./nutrients";

export const LINK_HOURS_DEFAULT = 48;
export const LINK_HOURS_MAX = 168;
/** Un envío con vínculo pendiente caduca a los 30 días. */
export const DIRECT_DAYS = 30;
/** Envíos pendientes por persona y 24 h (además del límite general de escrituras). */
export const SHARES_PER_DAY = 30;

export const foodPayloadSchema = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).nullable(),
  kcalPer100g: z.number().min(0).max(1000),
  proteinPer100g: z.number().min(0).max(100),
  carbsPer100g: z.number().min(0).max(100),
  fatPer100g: z.number().min(0).max(100),
  nutrients: z.record(z.string(), z.number().finite().min(0).max(1_000_000)),
  /** v3.6 NC14 · Alérgenos del alimento (dato del producto, no personal); ausentes = sin datos. */
  allergenTags: z.array(z.string()).max(14).optional(),
  allergenTraces: z.array(z.string()).max(14).optional(),
});
export type FoodPayload = z.infer<typeof foodPayloadSchema>;
export const recipePayloadSchema = recipeSchema;
export type RecipePayload = z.infer<typeof recipePayloadSchema>;

type FoodRow = { name: string; brand: string | null; kcalPer100g: number | null; proteinPer100g: number | null; carbsPer100g: number | null; fatPer100g: number | null; nutrients: unknown; allergens?: unknown };

/** Foto saneada de un alimento propio. Sin código de barras ni dueña; nutrientes solo del catálogo. */
export function foodPayload(f: FoodRow): FoodPayload {
  const nutrients: NutrientMap = sanitizeNutrients(f.nutrients);
  const al = readFoodAllergens(f.allergens);
  return foodPayloadSchema.parse({
    ...(al?.known ? { allergenTags: al.tags, allergenTraces: al.traces } : {}),
    name: f.name,
    brand: f.brand || null,
    kcalPer100g: f.kcalPer100g ?? 0,
    proteinPer100g: f.proteinPer100g ?? 0,
    carbsPer100g: f.carbsPer100g ?? 0,
    fatPer100g: f.fatPer100g ?? 0,
    nutrients,
  });
}

/** Foto saneada de una receta: los `foodId` que no son del catálogo común se quitan. `null` si la receta no es válida. */
export function recipePayload(r: { name: string; servings: number; items: unknown }, commonIds: Set<string>): RecipePayload | null {
  const p = recipeSchema.safeParse({ name: r.name, servings: r.servings, items: r.items });
  if (!p.success) return null;
  return {
    name: p.data.name,
    servings: p.data.servings,
    items: p.data.items.map((i) => {
      const { foodId, ...rest } = recipeItemSchema.parse(i);
      return foodId && commonIds.has(foodId) ? { foodId, ...rest } : rest;
    }),
  };
}

/** Ids de alimento enlazados en los ingredientes (para comprobar cuáles son del catálogo común). */
export function recipeFoodIds(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return [...new Set(items.flatMap((i) => (i && typeof i === "object" && typeof (i as { foodId?: unknown }).foodId === "string" ? [(i as { foodId: string }).foodId] : [])))];
}

/** Nombre libre para la copia de una receta («Nombre», «Nombre (2)»…; respeta el tope de 80). */
export function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; n < 1000; n++) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, 80 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${name.slice(0, 70)} (${Date.now() % 100000})`;
}

/** Token del enlace de un solo uso (se muestra una vez) y su hash (lo único que se guarda). */
export function newShareToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashShareToken(token) };
}

export const hashShareToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** El token tiene la forma esperada (43 caracteres base64url); si no, ni se consulta la BD. */
export const isShareToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);

/** Caducidad del enlace: horas pedidas acotadas a 1–168. */
export function linkExpiry(now: Date, hours: number | undefined): Date {
  const h = Math.min(LINK_HOURS_MAX, Math.max(1, Math.round(hours ?? LINK_HOURS_DEFAULT)));
  return new Date(now.getTime() + h * 3_600_000);
}

/** Resumen corto para la vista previa (nunca ids). */
export function shareSummary(kind: "FOOD" | "RECIPE", payload: unknown): string {
  if (kind === "FOOD") {
    const p = foodPayloadSchema.safeParse(payload);
    if (!p.success) return "";
    const f = p.data;
    return `Por 100 g: ${Math.round(f.kcalPer100g)} kcal · P ${f.proteinPer100g} · H ${f.carbsPer100g} · G ${f.fatPer100g}`;
  }
  const p = recipePayloadSchema.safeParse(payload);
  if (!p.success) return "";
  const n = p.data.items.length;
  return `${p.data.servings} ${p.data.servings === 1 ? "ración" : "raciones"} · ${n} ${n === 1 ? "ingrediente" : "ingredientes"}`;
}
