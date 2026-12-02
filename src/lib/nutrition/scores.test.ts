// v3.4 NC6 · Puntuaciones deterministas: cobertura, grasas y salud por sexo (solo dieta).
import { describe, expect, it } from "vitest";

import { effectiveGoals, goalTargets, withGoals } from "./nutrient-goals";
import { type NutrientMap, nutrientSummary } from "./nutrients";
import { allScores, fatScore, mineralScore, sexScore, subScore, vitaminScore } from "./scores";

const rowsFor = (n: NutrientMap, sex: string | null = "FEMALE") => {
  const goals = effectiveGoals(undefined, undefined, sex);
  return withGoals(nutrientSummary([{ date: "2026-12-01", nutrients: n }], goalTargets(goals)), goals);
};

describe("subScore", () => {
  it("proporcional por debajo del mínimo, con tope en 1", () => {
    expect(subScore(8, 16, null)).toBe(0.5);
    expect(subScore(40, 16, null)).toBe(1);
  });
  it("penaliza pasar del máximo y el solo-máximo", () => {
    expect(subScore(200, 100, 100)).toBe(0.5);
    expect(subScore(1500, null, 2000)).toBe(1);
    expect(subScore(4000, null, 2000)).toBe(0.5);
  });
});

describe("cobertura", () => {
  it("sin datos no cuenta como 0 y se nombra; con menos de 3 con dato no hay puntuación", () => {
    const s = mineralScore(rowsFor({ iron: 8, calcium: 950 }));
    expect(s.known).toBe(2);
    expect(s.value).toBeNull();
    expect(s.missing).toContain("Zinc");
    expect(s.formula.join(" ")).toMatch(/absorción del calcio/);
  });
  it("media de partes × 100", () => {
    const s = mineralScore(rowsFor({ iron: 8, calcium: 950, magnesium: 300 })); // 0.5, 1, 1
    expect(s.known).toBe(3);
    expect(s.value).toBe(83);
  });
  it("vitaminas: no incluye minerales", () => {
    const s = vitaminScore(rowsFor({ vitaminC: 95, vitaminD: 15, vitaminB12: 4, iron: 1 }));
    expect(s.parts.some((p) => p.key === "iron")).toBe(false);
    expect(s.value).toBe(100);
  });
});

describe("grasas", () => {
  const avg = { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 67 }; // 67·9/2000 = 30 %
  it("null sin kcal medias o con pocas partes con dato", () => {
    expect(fatScore(rowsFor({}), null).value).toBeNull();
    expect(fatScore(rowsFor({}), avg).value).toBeNull(); // solo la grasa total
  });
  it("calcula con referencias fijas", () => {
    // saturadas 22 g → 9,9 % ≤ 10 → 1 ; total 30 % → 1; linoleico 10 g → 4,5 % ≥ 4 → 1
    const s = fatScore(rowsFor({ saturatedFat: 22, linoleic: 10 }), avg);
    expect(s.known).toBe(3);
    expect(s.value).toBe(100);
    // saturadas 44 g → 19,8 % → 10/19,8
    const bad = fatScore(rowsFor({ saturatedFat: 44, linoleic: 10 }), avg);
    expect(bad.parts.find((p) => p.key === "saturatedFat")?.sub).toBe(0.51);
  });
  it("EPA+DHA: suma lo que haya, sin ninguno = sin datos", () => {
    const s = fatScore(rowsFor({ epa: 0.1, saturatedFat: 10, linoleic: 10 }), avg);
    expect(s.parts.find((p) => p.key === "epaDha")?.value).toBe(100);
    expect(fatScore(rowsFor({ saturatedFat: 10, linoleic: 10 }), avg).parts.find((p) => p.key === "epaDha")?.sub).toBeNull();
  });
});

describe("salud por sexo (solo dieta)", () => {
  const n = { iron: 16, folate: 330, calcium: 950, zinc: 11.7, selenium: 70, magnesium: 350, potassium: 3500, vitaminD: 15 };
  it("femenina por defecto y sin sexo; masculina con MALE", () => {
    expect(sexScore(rowsFor(n, "FEMALE"), "FEMALE").id).toBe("female");
    expect(sexScore(rowsFor(n, null), null).id).toBe("female");
    const m = sexScore(rowsFor(n, "MALE"), "MALE");
    expect(m.id).toBe("male");
    expect(m.parts.map((p) => p.key)).toEqual(["zinc", "selenium", "magnesium", "potassium", "vitaminD", "sodium"]);
    expect(m.value).toBe(100);
  });
  it("allScores devuelve vitaminas, minerales, grasas y una de salud", () => {
    expect(allScores(rowsFor(n), null, "FEMALE").map((s) => s.id)).toEqual(["vitamins", "minerals", "fats", "female"]);
  });
});
