import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { resetLocalHealthCache } from "@/lib/ai/local";
import { recipePhotoToDraft } from "@/lib/nutrition/recipe-draft";
import { saveAllergyProfile } from "@/lib/nutrition/allergy-service";
import { prisma } from "@/lib/prisma";
import { testStamp } from "@/test/stamp";

describe.skipIf(!process.env.DATABASE_URL)("receta desde una foto (BD real, IA local simulada)", () => {
  const stamp = testStamp();
  let userId = "";
  let stub: Server;
  const bodies: string[] = [];
  beforeAll(async () => {
    stub = createServer((req, res) => {
      if (req.url === "/health") return void res.writeHead(200).end("ok");
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        bodies.push(body);
        const content = { name: "Tortilla", servings: 2, fromDish: true, ingredients: [{ line: "3 huevos", name: `Huevo${stamp}`, grams: 180 }] };
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
      });
    });
    await new Promise<void>((r) => stub.listen(0, "127.0.0.1", r));
    vi.stubEnv("LOCAL_AI_BASE_URL", `http://127.0.0.1:${(stub.address() as AddressInfo).port}/v1`);
    resetLocalHealthCache();
    userId = (await prisma.user.create({ data: { email: `foto-${stamp}@test.dev`, name: "Foto", passwordHash: "x", aiConsentAt: new Date() } })).id;
    await prisma.foodProduct.create({ data: { name: `Huevo${stamp}`, kcalPer100g: 150, proteinPer100g: 12, carbsPer100g: 1, fatPer100g: 11, source: "own", ownerId: userId, allergens: { tags: ["en:eggs"], traces: [], known: true } } });
    await saveAllergyProfile(userId, { items: [{ tag: "en:eggs", kind: "ALLERGY" }] });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    resetLocalHealthCache();
    stub.close();
    await prisma.foodProduct.deleteMany({ where: { ownerId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("devuelve un borrador enlazado con su aviso de alérgenos y no guarda nada", async () => {
    const d = await recipePhotoToDraft(userId, { mime: "image/jpeg", base64: "/9j/4AAQ" });
    expect(d).toMatchObject({ name: "Tortilla", servings: 2, fromDish: true, unmatched: 0 });
    expect(d.items[0].grams).toBe(180);
    expect(d.items[0].warning).toMatch(/huevo/i);
    expect(await prisma.recipe.count({ where: { userId } })).toBe(0);
    // La lista de alergias no viaja a la IA
    expect(bodies.join("")).not.toContain("en:eggs");
  });
});
