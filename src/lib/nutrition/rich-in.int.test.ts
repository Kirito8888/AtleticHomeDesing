// v3.4 NC6 · «Alimentos ricos en X» con BD real: catálogo + propios de la dueña, JSON sobre columna, ración.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("ricos en X NC6 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./rich-in");
  const t = String(testStamp());
  let a: string;
  let b: string;
  const ids: string[] = [];

  const food = async (name: string, data: object) => {
    const f = await prisma.foodProduct.create({ data: { name: `${name}${t}`, kcalPer100g: 100, source: "own", ...data } });
    ids.push(f.id);
    return f;
  };

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./rich-in");
    a = (await prisma.user.create({ data: { email: `nc6a${t}@test.dev`, name: "A" } })).id;
    b = (await prisma.user.create({ data: { email: `nc6b${t}@test.dev`, name: "B" } })).id;
    await food("json", { source: "usda", nutrients: { zinc: 9 }, servingSizeG: 50 });
    await food("columna", { source: "openfoodfacts", ironPer100g: 7, servingSizeG: 200 });
    await food("jsonmanda", { source: "openfoodfacts", ironPer100g: 1, nutrients: { iron: 3 } });
    await food("propioA", { ownerId: a, ironPer100g: 5 });
    await food("propioB", { ownerId: b, ironPer100g: 99 });
    await food("sinkcal", { kcalPer100g: null, ironPer100g: 50 });
    await food("cero", { ironPer100g: 0 });
  });

  afterAll(async () => {
    await prisma.foodProduct.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("ordena por 100 g, el JSON manda, los propios ajenos no salen y sin dato/0/sin kcal no aparecen", async () => {
    const r = (await svc.richIn(a, "iron", "100g", 25)).filter((f) => f.name.endsWith(t));
    expect(r.map((f) => f.name.replace(t, ""))).toEqual(["columna", "propioA", "jsonmanda"]);
    expect(r.find((f) => f.name.startsWith("propioA"))?.own).toBe(true);
    expect(r.find((f) => f.name.startsWith("jsonmanda"))?.per100).toBe(3);
  });

  it("por ración multiplica y deja fuera lo que no trae ración", async () => {
    const r = (await svc.richIn(a, "iron", "racion", 25)).filter((f) => f.name.endsWith(t));
    expect(r.map((f) => f.name.replace(t, ""))).toEqual(["columna"]);
    expect(r[0]?.perServing).toBe(14);
  });

  it("clave fuera del catálogo → vacío; otra cuenta ve lo suyo", async () => {
    expect(await svc.richIn(a, "x'; DROP TABLE" as never)).toEqual([]);
    expect((await svc.richIn(b, "iron", "100g", 25)).some((f) => f.name.startsWith("propioB"))).toBe(true);
    expect((await svc.richIn(b, "iron", "100g", 25)).some((f) => f.name.startsWith("propioA"))).toBe(false);
  });
});
