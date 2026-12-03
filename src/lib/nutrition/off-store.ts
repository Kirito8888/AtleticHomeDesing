import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { NormalizedFood } from "@/lib/nutrition/openfoodfacts";
import { nutrientsFromOff } from "@/lib/nutrition/nutrients";
import { prisma } from "@/lib/prisma";

const OFF = "openfoodfacts";

/**
 * v3.4 NC1 · Guarda (o refresca) un producto de OpenFoodFacts por código de barras. **Nunca pisa un alimento propio**
 * (con dueña) **ni de otra fuente** (CIQUAL/USDA en NC1B): si el código ya es de uno de ellos, devuelve null y no toca nada.
 */
export async function upsertOffFood(food: NormalizedFood, opts: { raw?: unknown; syncedAt?: Date; now?: Date } = {}) {
  if (!food.barcode) return null;
  const now = opts.now ?? new Date();
  const { allergens, ...rest } = food;
  const data = {
    ...rest,
    nutrients: food.nutrients as Prisma.InputJsonValue,
    // v3.6 NC14 · sin datos de OFF = no se toca lo que ya hubiera (nunca se borra un dato por un envío incompleto)
    ...(allergens ? { allergens: allergens as unknown as Prisma.InputJsonValue } : {}),
    source: OFF,
    fetchedAt: now,
    ...(opts.syncedAt ? { syncedAt: opts.syncedAt } : {}),
    ...(opts.raw === undefined ? {} : { raw: opts.raw as Prisma.InputJsonValue }),
  };
  const existing = await prisma.foodProduct.findUnique({ where: { barcode: food.barcode }, select: { id: true, ownerId: true, source: true } });
  if (existing && (existing.ownerId || existing.source !== OFF)) return null;
  if (existing) return prisma.foodProduct.update({ where: { id: existing.id }, data });
  try {
    return await prisma.foodProduct.create({ data });
  } catch (err) {
    // Dos peticiones a la vez con el mismo código: gana la primera
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return prisma.foodProduct.findUnique({ where: { barcode: food.barcode } });
    throw err;
  }
}

/**
 * v3.4 NC1 · Rellena `nutrients` en los productos de OFF ya guardados que conservan la respuesta original (`raw`), sin red.
 * Los que no la tienen se completan al volver a sincronizarlos (catálogo semanal o código de barras de más de 30 días o sin nutrientes).
 * Solo toca `source = openfoodfacts` sin dueña.
 */
export async function backfillOffNutrients(limit = 500) {
  const rows = await prisma.foodProduct.findMany({
    where: { source: OFF, ownerId: null, nutrients: { equals: Prisma.DbNull }, raw: { not: Prisma.DbNull } },
    select: { id: true, raw: true },
    take: limit,
  });
  for (const r of rows) {
    const raw = r.raw as { nutriments?: Record<string, unknown> } | null;
    await prisma.foodProduct.update({ where: { id: r.id }, data: { nutrients: nutrientsFromOff(raw?.nutriments) as Prisma.InputJsonValue } });
  }
  return rows.length;
}
