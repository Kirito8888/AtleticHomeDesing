// v3.4 NC5 · Datos de «Gráficos» con BD real: solo lo de la dueña y el ISAK solo con clave de cifrado.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));
const key = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/security/data-key", async (orig) => ({ ...(await orig<typeof import("@/lib/security/data-key")>()), dataKeyConfigured: () => key.on }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("gráficos NC5 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./charts-service");
  const t = testStamp();
  let a: string;
  let b: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./charts-service");
    a = (await prisma.user.create({ data: { email: `ga${t}@test.dev`, name: "A" } })).id;
    b = (await prisma.user.create({ data: { email: `gb${t}@test.dev`, name: "B" } })).id;
    const day = new Date("2026-11-02T00:00:00Z");
    await prisma.recoveryMetrics.create({ data: { userId: a, date: day, bodyWeightKg: 70, bodyFatPct: 20, bodyCompSource: "APPLE_BIA" } });
    await prisma.recoveryMetrics.create({ data: { userId: b, date: day, bodyWeightKg: 99 } });
    await prisma.macros.create({ data: { userId: a, date: day, mealType: "LUNCH", quantityG: 100, kcal: 500, proteinG: 30, carbsG: 50, fatG: 10, ironMg: 2 } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("solo devuelve lo de la dueña y deja las tomas con sus nutrientes", async () => {
    const mine = await svc.chartsData(a, "2026-11-01", "2026-11-07");
    expect(mine.metrics.map((m) => m.bodyWeightKg)).toEqual([70]);
    expect(mine.meals).toHaveLength(1);
    expect(mine.meals[0].nutrients.iron).toBe(2);
    const other = await svc.chartsData(b, "2026-11-01", "2026-11-07");
    expect(other.metrics.map((m) => m.bodyWeightKg)).toEqual([99]);
    expect(other.meals).toHaveLength(0);
  });
  it("sin clave de cifrado el ISAK no se lee (null)", async () => {
    key.on = false;
    try {
      expect((await svc.chartsData(a, "2026-11-01", "2026-11-07")).isak).toBeNull();
    } finally {
      key.on = true;
    }
  });
  it("NC9: los marcadores propios solo salen de la dueña y, sin clave de cifrado, son null", async () => {
    const bio = await import("@/lib/health/biomarker-service");
    const { id } = await bio.createBiomarker(a, { name: "Mi marcador", kind: "scale" });
    await bio.setBiomarkerEntry(a, id, "2026-11-02", 6);
    const mine = await svc.chartsData(a, "2026-11-01", "2026-11-07");
    expect(mine.biomarkers?.map((x) => x.name)).toEqual(["Mi marcador"]);
    expect((await svc.chartsData(b, "2026-11-01", "2026-11-07")).biomarkers).toEqual([]);
    key.on = false;
    try {
      expect((await svc.chartsData(a, "2026-11-01", "2026-11-07")).biomarkers).toBeNull();
    } finally {
      key.on = true;
    }
  });
});
