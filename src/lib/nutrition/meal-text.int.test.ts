import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { mealTextToDraft } from "@/lib/nutrition/food-ai";
import { prisma } from "@/lib/prisma";
import { testStamp } from "@/test/stamp";

describe.skipIf(!process.env.DATABASE_URL)("comida descrita (BD real)", () => {
  let userId = "";
  const stamp = testStamp();
  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { email: `descrita-${stamp}@test.dev`, name: "Descrita", passwordHash: "x" } })).id;
    await prisma.foodProduct.create({ data: { name: `Quinoa${stamp}`, kcalPer100g: 120, proteinPer100g: 4, carbsPer100g: 21, fatPer100g: 2, source: "own", ownerId: userId } });
  });
  afterAll(async () => {
    await prisma.foodProduct.deleteMany({ where: { ownerId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("sin consentimiento de IA lee el texto sin ella, enlaza y no anota nada", async () => {
    const before = process.env.LIFEOS_FAKE_AI;
    process.env.LIFEOS_FAKE_AI = "0";
    try {
      const d = await mealTextToDraft(userId, `150 g de Quinoa${stamp}`);
      expect(d.model).toBe("sin IA");
      expect(d.notice).toContain("sin IA");
      expect(d.items).toMatchObject([{ grams: 150, match: { name: `Quinoa${stamp}` } }]);
      expect(await prisma.macros.count({ where: { userId } })).toBe(0);
    } finally {
      process.env.LIFEOS_FAKE_AI = before;
    }
  });
});
