import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { NUTRIENT_KEYS, type NutrientKey, nutrientDef } from "@/lib/nutrition/nutrients";
import { prisma } from "@/lib/prisma";

/** v3.4 NC6 · Alimentos ricos en un nutriente: catálogo común (OFF, CIQUAL, USDA) y alimentos propios de la dueña. */
export const RICH_LIMIT = 25;

export type RichPer = "100g" | "racion";

export type RichFood = {
  id: string;
  name: string;
  brand: string | null;
  source: string;
  own: boolean;
  servingSizeG: number | null;
  /** Cantidad del nutriente por 100 g. */
  per100: number;
  /** Cantidad por ración (null si el alimento no trae el tamaño de ración). */
  perServing: number | null;
  kcalPer100g: number;
};

export const isNutrientKey = (k: unknown): k is NutrientKey => typeof k === "string" && (NUTRIENT_KEYS as string[]).includes(k);

/**
 * Los más ricos en `key`, de mayor a menor. Solo alimentos comunes o propios de `userId` (nunca los de otra persona) con
 * kcal conocidas. El valor sale del JSON `nutrients` y, si falta, de la columna antigua (el JSON manda, como `foodNutrients`).
 * Sin dato = no aparece (nunca 0). «Por ración» deja fuera los que no traen `servingSizeG`.
 * `key` y la columna salen solo de la lista blanca del catálogo.
 */
export async function richIn(userId: string, key: NutrientKey, per: RichPer = "100g", limit = RICH_LIMIT): Promise<RichFood[]> {
  if (!isNutrientKey(key)) return [];
  const legacy = (nutrientDef(key).legacy as { food?: string } | undefined)?.food;
  const col = legacy && /^[A-Za-z0-9]+$/.test(legacy) ? Prisma.sql`"${Prisma.raw(legacy)}"` : Prisma.sql`NULL::float8`;
  const order = per === "racion" ? Prisma.sql`v * "servingSizeG" / 100 DESC` : Prisma.sql`v DESC`;
  const serving = per === "racion" ? Prisma.sql`AND "servingSizeG" IS NOT NULL AND "servingSizeG" > 0` : Prisma.empty;
  const take = Math.max(1, Math.min(RICH_LIMIT, Math.trunc(limit)));
  const rows = await prisma.$queryRaw<
    Array<{ id: string; name: string; brand: string | null; source: string; ownerId: string | null; servingSizeG: number | null; kcalPer100g: number; v: number }>
  >(Prisma.sql`
    SELECT id, name, brand, source, "ownerId", "servingSizeG", "kcalPer100g", v FROM (
      SELECT id, name, brand, source, "ownerId", "servingSizeG", "kcalPer100g",
        COALESCE(CASE WHEN jsonb_typeof(nutrients -> ${key}::text) = 'number' THEN (nutrients ->> ${key}::text)::float8 END, ${col}) AS v
      FROM "FoodProduct"
      WHERE ("ownerId" IS NULL OR "ownerId" = ${userId}) AND "kcalPer100g" IS NOT NULL
    ) t
    WHERE v IS NOT NULL AND v > 0 ${serving}
    ORDER BY ${order}, name ASC
    LIMIT ${take}`);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    brand: r.brand,
    source: r.source,
    own: r.ownerId === userId,
    servingSizeG: r.servingSizeG,
    per100: Math.round(r.v * 100) / 100,
    perServing: r.servingSizeG && r.servingSizeG > 0 ? Math.round(((r.v * r.servingSizeG) / 100) * 100) / 100 : null,
    kcalPer100g: r.kcalPer100g,
  }));
}
