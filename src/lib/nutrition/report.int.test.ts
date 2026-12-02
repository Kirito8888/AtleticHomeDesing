// v3.4 NC4 · Informe de nutrición con BD real: solo lo de la dueña, rango, días sin registro y objetivos propios.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readPrefs } from "@/lib/rules/prefs";
import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("informe de nutrición NC4 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let report: typeof import("./report-service");
  let prefsSvc: typeof import("@/lib/rules/prefs-service");
  const t = testStamp();
  let a: string;
  let b: string;

  const meal = (userId: string, date: string, kcal: number, nutrients: object) =>
    prisma.macros.create({ data: { userId, date: new Date(`${date}T00:00:00Z`), mealType: "LUNCH", customName: "x", quantityG: 100, kcal, proteinG: 10, carbsG: 20, fatG: 5, nutrients } });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    report = await import("./report-service");
    prefsSvc = await import("@/lib/rules/prefs-service");
    a = (await prisma.user.create({ data: { email: `nc4a${t}@test.dev`, name: "A" } })).id;
    b = (await prisma.user.create({ data: { email: `nc4b${t}@test.dev`, name: "B" } })).id;
    await prisma.athleteProfile.create({ data: { userId: a, sex: "MALE" } });
    await meal(a, "2026-11-23", 2000, { iron: 6 });
    await meal(a, "2026-11-25", 1000, { iron: 4 });
    await meal(b, "2026-11-23", 9999, { iron: 99 });
  });

  afterAll(async () => {
    await prisma.macros.deleteMany({ where: { userId: { in: [a, b] } } });
    await prisma.athleteProfile.deleteMany({ where: { userId: { in: [a, b] } } });
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("solo cuenta lo de la dueña, excluye y nombra los días sin registro", async () => {
    const x = await report.nutritionReport(a, "2026-11-23", "2026-11-29");
    expect(x.logged).toEqual(["2026-11-23", "2026-11-25"]);
    expect(x.missing).toHaveLength(5);
    expect(x.avg?.kcal).toBe(1500);
    const iron = x.rows.find((r) => r.key === "iron");
    expect(iron).toMatchObject({ avg: 5, min: 11, status: "low" }); // hombre: 11 mg
    const y = await report.nutritionReport(b, "2026-11-23", "2026-11-29");
    expect(y.avg?.kcal).toBe(9999);
  });

  it("un objetivo propio manda sobre la EFSA", async () => {
    await prefsSvc.updatePrefs(a, { nutrientGoals: { iron: { min: 4, max: 8 } } });
    const x = await report.nutritionReport(a, "2026-11-23", "2026-11-29");
    expect(x.rows.find((r) => r.key === "iron")).toMatchObject({ min: 4, max: 8, source: "own", status: "ok" });
  });

  it("las preferencias rechazan mín. > máx.", () => {
    const ok = readPrefs({ nutrientGoals: { iron: { min: 10, max: 5 } } });
    expect(ok.nutrientGoals).toEqual({}); // todo el JSON inválido vuelve a los valores por defecto
  });
});
