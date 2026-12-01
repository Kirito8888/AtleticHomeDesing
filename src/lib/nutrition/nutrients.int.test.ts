// v3.4 NC1 · Nutrientes ampliados: foto en la toma, «sin datos» (nunca 0), re-sincronizar OFF sin pisar alimentos propios,
// relleno desde `raw`, netos solo con la casilla, azúcar y fibra del día, copiar y papelera con el JSON.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("nutrientes ampliados NC1 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let store: typeof import("./off-store");
  let off: typeof import("./openfoodfacts");
  let tpl: typeof import("./meal-templates");
  let micros: typeof import("./micros-service");
  const t = testStamp();
  const code = (i: number) => `98${String(t).slice(-7)}${i}`;
  const day = "2026-11-20";
  let a: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    store = await import("./off-store");
    off = await import("./openfoodfacts");
    tpl = await import("./meal-templates");
    micros = await import("./micros-service");
    a = (await prisma.user.create({ data: { email: `nc1-a-${t}@test.dev` } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
    await prisma.foodProduct.deleteMany({ where: { barcode: { startsWith: `98${String(t).slice(-7)}` } } });
  });

  const offFood = (i: number, nutriments: Record<string, unknown>) =>
    off.normalizeOffProduct({ code: code(i), product_name: `Zumo nc1 ${t} ${i}`, nutriments: { "energy-kcal_100g": 45, proteins_100g: 0.5, carbohydrates_100g: 10, fat_100g: 0, ...nutriments } })!;

  it("un producto OFF con vitaminas las guarda en la toma (cantidad comida); uno sin ellas no inventa nada", async () => {
    const withVit = await store.upsertOffFood(offFood(1, { "vitamin-c_100g": 0.04, sugars_100g: 9, fiber_100g: 0.2, calcium_100g: 0.01 }));
    const without = await store.upsertOffFood(offFood(2, {}));
    const e1 = await svc.createEntry(a, { date: day, mealType: "BREAKFAST", foodProductId: withVit!.id, quantityG: 250, eatenAt: new Date("2026-11-20T07:30:00Z") });
    expect(e1.nutrients).toMatchObject({ vitaminC: 100, sugars: 22.5, fiber: 0.5, calcium: 25 });
    expect(e1).toMatchObject({ sugarsG: 22.5, fiberG: 0.5, calciumMg: 25, ironMg: null, carbsG: 25 });
    expect(e1.eatenAt?.toISOString()).toBe("2026-11-20T07:30:00.000Z");
    const e2 = await svc.createEntry(a, { date: day, mealType: "BREAKFAST", foodProductId: without!.id, quantityG: 100 });
    expect(e2.nutrients).toEqual({});
    expect(e2).toMatchObject({ sugarsG: null, fiberG: null, calciumMg: null });

    // Azúcar y fibra del día: suma de lo conocido y en cuántas tomas
    const d = await svc.getDay(a, day);
    expect(d.extra.sugarsG).toEqual({ value: 22.5, known: 1, of: 2 });
    // Vista de micros (semana): la vitamina C sale con dato; una que no trae nadie, «sin datos» (null, no 0)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-21T10:00:00Z"));
    try {
      const o = await micros.microsOverview(a);
      expect(o.rows.find((r) => r.key === "vitaminC")?.avg).toBe(100);
      expect(o.rows.find((r) => r.key === "vitaminK")?.avg).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin ninguna toma con el dato, el día dice «sin datos» (null)", async () => {
    await svc.createEntry(a, { date: "2026-11-19", mealType: "LUNCH", customName: "Arroz", quantityG: 200, kcal: 260, proteinG: 5, carbsG: 56, fatG: 1 });
    const d = await svc.getDay(a, "2026-11-19");
    expect(d.extra.sugarsG.value).toBeNull();
    expect(d.extra.fiberG.value).toBeNull();
  });

  it("re-sincronizar OFF nunca pisa un alimento propio con el mismo código", async () => {
    const own = await prisma.foodProduct.create({ data: { barcode: code(3), name: "Mi yogur", kcalPer100g: 60, ownerId: a, source: "own" } });
    expect(await store.upsertOffFood(offFood(3, { "vitamin-c_100g": 1 }))).toBeNull();
    expect(await prisma.foodProduct.findUniqueOrThrow({ where: { id: own.id } })).toMatchObject({ name: "Mi yogur", kcalPer100g: 60, ownerId: a, nutrients: null });
  });

  it("los ya guardados con su respuesta original reciben los nutrientes sin red; los propios no se tocan", async () => {
    const old = await prisma.foodProduct.create({ data: { barcode: code(4), name: "Viejo", source: "openfoodfacts", raw: { nutriments: { "vitamin-d_100g": 0.000002, iron_100g: 0.003 } } } });
    const own = await prisma.foodProduct.create({ data: { barcode: code(5), name: "Propio", source: "own", ownerId: a, raw: { nutriments: { iron_100g: 1 } } } });
    expect(await store.backfillOffNutrients()).toBeGreaterThanOrEqual(1);
    expect((await prisma.foodProduct.findUniqueOrThrow({ where: { id: old.id } })).nutrients).toEqual({ vitaminD: 2, iron: 3 });
    expect((await prisma.foodProduct.findUniqueOrThrow({ where: { id: own.id } })).nutrients).toBeNull();
  });

  it("alimento propio: netos tal cual salvo con la casilla «la etiqueta incluye la fibra»", async () => {
    const base = { name: `Barrita ${t}`, kcalPer100g: 400, proteinPer100g: 10, carbsPer100g: 60, fatPer100g: 15, fiberPer100g: 8 };
    expect((await svc.createOwnFood(a, base)).carbsPer100g).toBe(60);
    expect((await svc.createOwnFood(a, { ...base, labelIncludesFiber: true })).carbsPer100g).toBe(52);
  });

  it("repetir una comida copia la foto de nutrientes; la papelera y la hora inválida no rompen", async () => {
    const r = await tpl.copyMeal(a, day, "2026-11-22", "BREAKFAST");
    expect(r.copied).toBe(2);
    const copied = await prisma.macros.findMany({ where: { userId: a, date: new Date("2026-11-22") }, orderBy: { sugarsG: { sort: "asc", nulls: "last" } } });
    expect(copied[0].nutrients).toMatchObject({ vitaminC: 100 });
    expect(copied[0].eatenAt).toBeNull();
    expect(copied[1].nutrients).toEqual({});
    expect(() => svc.createEntrySchema.parse({ date: day, mealType: "LUNCH", customName: "x", quantityG: 1, kcal: 1, proteinG: 0, carbsG: 0, fatG: 0, eatenAt: "ayer" })).toThrow();
  });
});
