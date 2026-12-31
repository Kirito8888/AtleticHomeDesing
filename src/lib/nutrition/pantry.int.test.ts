import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addToShopping, listPantry, savePantryItem, stockFromShopping } from "@/lib/nutrition/pantry-service";
import { prisma } from "@/lib/prisma";
import { testStamp } from "@/test/stamp";

describe.skipIf(!process.env.DATABASE_URL)("despensa (BD real)", () => {
  let userId = "";
  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { email: `despensa-${testStamp()}@test.dev`, name: "Despensa", passwordHash: "x" } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("apunta sin duplicar por nombre y descuenta al crear la lista", async () => {
    await savePantryItem(userId, { name: "Arroz", grams: 100 });
    await savePantryItem(userId, { name: "arróz", grams: 250 });
    expect((await listPantry(userId)).map((p) => p.grams)).toEqual([250]);
    const r = await addToShopping(userId, [
      { name: "Arroz", qty: "400 g" },
      { name: "Huevo", qty: "120 g" },
    ]);
    expect(r).toEqual({ added: 2, covered: [], reduced: 1 });
    const list = await prisma.shoppingItem.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { name: true, qty: true } });
    expect(list).toEqual([
      { name: "Arroz", qty: "150 g" },
      { name: "Huevo", qty: "120 g" },
    ]);
  });

  it("lo comprado pasa a la despensa sumando gramos, y sin gramos conocidos queda sin cantidad", async () => {
    await prisma.shoppingItem.updateMany({ where: { userId }, data: { done: true } });
    await prisma.shoppingItem.create({ data: { userId, name: "Leche", qty: "2 bricks", done: true } });
    await prisma.shoppingItem.create({ data: { userId, name: "Pan" } });
    expect(await stockFromShopping(userId)).toEqual({ moved: 3 });
    const pantry = Object.fromEntries((await listPantry(userId)).map((p) => [p.name, p.grams]));
    expect(pantry).toEqual({ arróz: 400, Huevo: 120, Leche: null });
    expect((await prisma.shoppingItem.findMany({ where: { userId } })).map((i) => i.name)).toEqual(["Pan"]);
  });
});
