// Integración (v3.4 NC1B): importación idempotente de CIQUAL/USDA, nombres revisables y búsqueda con los de laboratorio primero.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

import { ciqualFixture, usdaFixture } from "./reference-fixtures";
import { parseCiqual } from "./ciqual";
import { parseUsda } from "./usda";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("alimentos de laboratorio NC1B (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let store: typeof import("./store");
  let names: typeof import("./names");
  let svc: typeof import("@/lib/nutrition/service");
  const t = testStamp();
  let owner: string;
  const refs = ["90001", "90002", "90003"];
  const ciqual = () => parseCiqual(ciqualFixture(), "2020").foods;

  beforeAll(async () => {
    process.env.LIFEOS_FAKE_AI = "1";
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    store = await import("./store");
    names = await import("./names");
    svc = await import("@/lib/nutrition/service");
    owner = (await prisma.user.create({ data: { email: `ref-${t}@test.dev` } })).id;
    await prisma.foodProduct.deleteMany({ where: { source: { in: ["ciqual", "usda"] } } });
  });
  afterAll(async () => {
    await prisma.foodProduct.deleteMany({ where: { OR: [{ source: { in: ["ciqual", "usda"] } }, { barcode: { startsWith: `98${String(t).slice(-6)}` } }, { ownerId: owner }] } });
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
    delete process.env.LIFEOS_FAKE_AI;
  });

  it("importa sin dueña ni código; la segunda pasada no cambia nada", async () => {
    expect(await store.upsertReferenceFoods(prisma, ciqual())).toEqual({ created: 3, updated: 0, unchanged: 0 });
    expect(await store.upsertReferenceFoods(prisma, ciqual())).toEqual({ created: 0, updated: 0, unchanged: 3 });
    const rows = await prisma.foodProduct.findMany({ where: { source: "ciqual", sourceRef: { in: refs } } });
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.ownerId).toBeNull();
      expect(r.barcode).toBeNull();
      expect(r.nameStatus).toBe("original");
      expect(r.originalName).toBe(r.name);
    }
    const rice = rows.find((r) => r.sourceRef === "90001")!;
    expect(rice).toMatchObject({ kcalPer100g: 130, fiberPer100g: 0.4, sourceVersion: "2020" });
    expect((rice.nutrients as Record<string, number>).sodium).toBe(1.5);
  });

  it("la simulación no escribe", async () => {
    const c = await store.upsertReferenceFoods(prisma, parseUsda(usdaFixture(), "SR Legacy 2018-04").foods, { dryRun: true });
    expect(c.created).toBe(3);
    expect(await prisma.foodProduct.count({ where: { source: "usda" } })).toBe(0);
  });

  it("USDA: hidratos netos y columnas antiguas", async () => {
    await store.upsertReferenceFoods(prisma, parseUsda(usdaFixture(), "SR Legacy 2018-04").foods);
    const rice = await prisma.foodProduct.findFirstOrThrow({ where: { source: "usda", sourceRef: "900001" } });
    expect(rice.carbsPer100g).toBe(27.77);
    expect(rice.raw).toMatchObject({ carbsByDifferenceG: 28.17 });
  });

  it("traduce como borrador, conserva el original y la reimportación no pisa el nombre revisado", async () => {
    const r = await names.translatePendingNames(100);
    expect(r.pending).toBe(0);
    const rice = await prisma.foodProduct.findFirstOrThrow({ where: { source: "ciqual", sourceRef: "90001" } });
    expect(rice).toMatchObject({ name: "Arroz, blanco, cocido", nameStatus: "draft", originalName: "Rice, white, cooked" });
    await names.reviewName(rice.id, { action: "edit", name: "Arroz blanco cocido" });
    expect(await store.upsertReferenceFoods(prisma, ciqual())).toMatchObject({ created: 0, updated: 0 });
    const again = await prisma.foodProduct.findUniqueOrThrow({ where: { id: rice.id } });
    expect(again).toMatchObject({ name: "Arroz blanco cocido", nameStatus: "reviewed" });
    // volver al original
    await names.reviewName(rice.id, { action: "revert" });
    expect((await prisma.foodProduct.findUniqueOrThrow({ where: { id: rice.id } })).name).toBe("Rice, white, cooked");
  });

  it("si cambia el nombre original, vuelve a «original»", async () => {
    const foods = ciqual().map((f) => (f.sourceRef === "90002" ? { ...f, name: "Lentil, green, boiled" } : f));
    expect(await store.upsertReferenceFoods(prisma, foods)).toMatchObject({ updated: 1 });
    expect(await prisma.foodProduct.findFirstOrThrow({ where: { source: "ciqual", sourceRef: "90002" } })).toMatchObject({ name: "Lentil, green, boiled", nameStatus: "original" });
  });

  it("no toca alimentos de OFF ni propios", async () => {
    const off = await prisma.foodProduct.create({ data: { barcode: `98${String(t).slice(-6)}0001`, name: "Arroz marca zztest", source: "openfoodfacts", kcalPer100g: 350 } });
    const own = await prisma.foodProduct.create({ data: { name: "Arroz de la abuela zztest", source: "own", ownerId: owner, kcalPer100g: 100 } });
    await store.upsertReferenceFoods(prisma, ciqual());
    expect(await prisma.foodProduct.findUniqueOrThrow({ where: { id: off.id } })).toMatchObject({ source: "openfoodfacts", name: "Arroz marca zztest", kcalPer100g: 350 });
    expect(await prisma.foodProduct.findUniqueOrThrow({ where: { id: own.id } })).toMatchObject({ source: "own", ownerId: owner });
  });

  it("búsqueda: propios → laboratorio → OFF; también por el nombre original", async () => {
    await names.translatePendingNames(100);
    const res = await svc.searchLocalFoods(owner, "arroz", 20);
    const order = res.map((p) => p.source);
    expect(order[0]).toBe("own");
    expect(order.indexOf("ciqual")).toBeGreaterThan(0);
    expect(order.indexOf("ciqual")).toBeLessThan(order.indexOf("openfoodfacts"));
    expect(res.every((p) => !("raw" in p))).toBe(true);
    // por el inglés original
    expect((await svc.searchLocalFoods(owner, "chicken breast", 5)).map((p) => p.sourceRef)).toContain("90003");
    // otra usuaria no ve el alimento propio
    const other = await svc.searchLocalFoods("otra", "abuela zztest", 5);
    expect(other).toHaveLength(0);
  });

  it("sin IA local los nombres se quedan como vienen (503)", async () => {
    process.env.LIFEOS_FAKE_AI = "0";
    await prisma.foodProduct.updateMany({ where: { source: "ciqual" }, data: { nameStatus: "original" } });
    await expect(names.translatePendingNames(5)).rejects.toMatchObject({ status: 503 });
    process.env.LIFEOS_FAKE_AI = "1";
  });
});
