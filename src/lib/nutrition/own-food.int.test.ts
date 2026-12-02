// v3.4 NC3 · Alimento propio completo (BD real): nutrientes en JSON + columnas antiguas, netos, código propio por usuaria,
// recetas con alimentos enlazados y borrador de receta con la IA local simulada (503 sin servidor, sin consentimiento, sin URL).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const ai = vi.hoisted(() => ({ up: true, reply: "{}", prompts: [] as string[] }));
vi.mock("@/lib/ai/local", () => ({
  localConfig: () => ({ baseUrl: "http://127.0.0.1:1/v1", apiKey: null, model: "x", timeoutMs: 1000 }),
  localHealthy: async () => ai.up,
  localLimiter: { run: <T,>(fn: () => Promise<T>) => fn() },
  localChat: async (_cfg: unknown, p: { messages: Array<{ text: string }> }) => {
    ai.prompts.push(p.messages[0].text);
    return { text: ai.reply };
  },
}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("alimentos propios NC3 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let draft: typeof import("./recipe-draft");
  const t = testStamp();
  const code = `97${String(t).slice(-8)}`;
  let a: string;
  let b: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    draft = await import("./recipe-draft");
    a = (await prisma.user.create({ data: { email: `nc3-a-${t}@test.dev`, aiConsentAt: new Date() } })).id;
    b = (await prisma.user.create({ data: { email: `nc3-b-${t}@test.dev` } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });
  beforeEach(() => {
    ai.up = true;
    ai.prompts = [];
  });

  const base = { name: `Galleta ${t}`, kcalPer100g: 450, proteinPer100g: 6, carbsPer100g: 70, fatPer100g: 16 };

  it("guarda el JSON, sincroniza las columnas antiguas y deja «sin datos» lo no rellenado", async () => {
    const f = await svc.createOwnFood(a, { ...base, nutrients: { vitaminC: 12, fiber: 3, salt: 1.25, inventada: 9 } });
    expect(f.nutrients).toEqual({ vitaminC: 12, fiber: 3, salt: 1.25, sodium: 500 });
    expect(f).toMatchObject({ fiberPer100g: 3, saltPer100g: 1.25, sodiumPer100g: 500, ironPer100g: null, source: "own", ownerId: a });
  });

  it("netos: la casilla resta la fibra del mapa", async () => {
    const f = await svc.createOwnFood(a, { ...base, name: `Barrita ${t}`, carbsPer100g: 30, nutrients: { fiber: 5 }, labelIncludesFiber: true });
    expect(f.carbsPer100g).toBe(25);
  });

  it("código de barras propio: solo lo encuentra la dueña y no se repite", async () => {
    await svc.createOwnFood(a, { ...base, name: `Con código ${t}`, barcode: code });
    expect((await svc.getFoodByBarcode(code, a)).name).toBe(`Con código ${t}`);
    await expect(svc.createOwnFood(a, { ...base, name: `Otro ${t}`, barcode: code })).rejects.toMatchObject({ status: 409 });
    await expect(svc.getFoodByBarcode(code, b)).rejects.toThrow(); // OFF no se consulta en test: sin red falla, nunca devuelve lo de A
  });

  it("receta desde texto: quita la URL antes de la IA, enlaza y deja sin enlazar lo desconocido", async () => {
    await svc.createOwnFood(a, { ...base, name: `Arroz nc3 ${t}`, kcalPer100g: 130 });
    ai.reply = JSON.stringify({ name: "Arroz", servings: 2, ingredients: [{ line: "200 g de arroz", name: `Arroz nc3 ${t}`, grams: 200 }, { line: "polvo de unicornio", name: `zzqxj${t}`, grams: null }] });
    const d = await draft.recipeTextToDraft(a, "200 g de arroz y polvo de unicornio. Fuente: https://ejemplo.invalid/receta");
    expect(ai.prompts[0]).not.toContain("ejemplo.invalid");
    expect(ai.prompts[0]).toContain("[enlace]");
    expect(d).toMatchObject({ name: "Arroz", servings: 2, unmatched: 1, urlsRemoved: true });
    expect(d.items[0]).toMatchObject({ grams: 200, match: { name: `Arroz nc3 ${t}`, kcalPer100g: 130 } });
    expect(d.items[1]).toMatchObject({ match: null, grams: null });
  });

  it("solo un enlace → 422 sin llamar a la IA; sin consentimiento → 403; IA local apagada → 503", async () => {
    await expect(draft.recipeTextToDraft(a, "https://ejemplo.invalid/x")).rejects.toMatchObject({ status: 422, details: { code: "url_not_allowed" } });
    expect(ai.prompts).toHaveLength(0);
    await expect(draft.recipeTextToDraft(b, "200 g de arroz")).rejects.toMatchObject({ status: 403 });
    ai.up = false;
    await expect(draft.recipeTextToDraft(a, "200 g de arroz")).rejects.toMatchObject({ status: 503, details: { code: "ai_local_down" } });
  });

  it("JSON de la IA fuera de contrato → 502", async () => {
    ai.reply = JSON.stringify({ ingredients: "no" });
    await expect(draft.recipeTextToDraft(a, "200 g de arroz")).rejects.toMatchObject({ status: 502 });
  });
});
