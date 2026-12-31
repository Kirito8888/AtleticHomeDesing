import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { discountPantry, gramsOfQty, pantryKey } from "@/lib/nutrition/pantry";
import { prisma } from "@/lib/prisma";

export const PANTRY_MAX = 300;
const MAX_GRAMS = 100_000;

export const pantryItemSchema = z.object({ name: z.string().trim().min(1).max(80), grams: z.number().min(1).max(MAX_GRAMS).nullish() });
export const pantryPatchSchema = z.object({ grams: z.number().min(1).max(MAX_GRAMS).nullable() });

const select = { id: true, name: true, grams: true } as const;

export function listPantry(userId: string) {
  return prisma.pantryItem.findMany({ where: { userId }, orderBy: { key: "asc" }, select });
}

/** Alta a mano: si ya estaba, manda lo último que escribe la usuaria. */
export async function savePantryItem(userId: string, input: z.infer<typeof pantryItemSchema>) {
  const key = pantryKey(input.name);
  const exists = await prisma.pantryItem.findUnique({ where: { userId_key: { userId, key } }, select: { id: true } });
  if (!exists && (await prisma.pantryItem.count({ where: { userId } })) >= PANTRY_MAX) throw new ApiError(422, `La despensa admite ${PANTRY_MAX} cosas`);
  return prisma.pantryItem.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, name: input.name, grams: input.grams ?? null },
    update: { name: input.name, grams: input.grams ?? null },
    select,
  });
}

/** Ingredientes a la lista de la compra descontando la despensa. */
export async function addToShopping(userId: string, needs: Array<{ name: string; qty: string | null }>) {
  const { toBuy, covered, reduced } = discountPantry(needs, await listPantry(userId));
  if (toBuy.length) await prisma.shoppingItem.createMany({ data: toBuy.map((i) => ({ userId, name: i.name.slice(0, 80), qty: i.qty })) });
  return { added: toBuy.length, covered, reduced };
}

/**
 * «Guardar lo comprado en la despensa»: lo tachado pasa a la despensa y sale de la lista. Los gramos se suman solo si los dos
 * se conocen; si no se sabe cuánto se ha comprado, la cantidad queda sin apuntar (no descontará).
 */
export async function stockFromShopping(userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pantry:${userId}`}))`;
    const done = await tx.shoppingItem.findMany({ where: { userId, done: true }, select: { id: true, name: true, qty: true } });
    let room = PANTRY_MAX - (await tx.pantryItem.count({ where: { userId } }));
    const moved: string[] = [];
    for (const it of done) {
      const key = pantryKey(it.name);
      const bought = gramsOfQty(it.qty);
      const cur = await tx.pantryItem.findUnique({ where: { userId_key: { userId, key } }, select: { id: true, grams: true } });
      if (cur) {
        const grams = cur.grams != null && bought != null ? Math.min(MAX_GRAMS, cur.grams + bought) : null;
        await tx.pantryItem.update({ where: { id: cur.id }, data: { grams } });
      } else if (room > 0) {
        room--;
        await tx.pantryItem.create({ data: { userId, key, name: it.name, grams: bought == null ? null : Math.min(MAX_GRAMS, bought) } });
      } else continue; // despensa llena: se queda en la lista
      moved.push(it.id);
    }
    if (moved.length) await tx.shoppingItem.deleteMany({ where: { userId, id: { in: moved } } });
    return { moved: moved.length };
  });
}
