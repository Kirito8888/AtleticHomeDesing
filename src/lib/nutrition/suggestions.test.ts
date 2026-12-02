// v3.4 NC6 · Sugerencias: brechas de hoy y candidatos (recientes primero).
import { describe, expect, it } from "vitest";

import { effectiveGoals, goalTargets, withGoals } from "./nutrient-goals";
import { type NutrientMap, nutrientSummary } from "./nutrients";
import { type Candidate, suggestFor, todayGaps } from "./suggestions";

const rows = (n: NutrientMap) => {
  const goals = effectiveGoals(undefined, undefined, "FEMALE");
  return withGoals(nutrientSummary([{ date: "2026-12-02", nutrients: n }], goalTargets(goals)), goals);
};

describe("todayGaps", () => {
  it("solo con dato hoy y por debajo del mínimo; sin dato se nombra y no se sugiere", () => {
    const { gaps, noDataToday } = todayGaps(rows({ iron: 4, calcium: 950, fiber: 5 }));
    expect(gaps.map((g) => g.key)).toEqual(["fiber", "iron"]); // falta relativa: fibra 80 %, hierro 75 %
    expect(noDataToday).toContain("Zinc");
    expect(gaps.find((g) => g.key === "calcium")).toBeUndefined();
  });
  it("máximo 3 y el sodio (solo máximo) nunca es una brecha", () => {
    const { gaps } = todayGaps(rows({ iron: 1, fiber: 1, calcium: 1, zinc: 1, sodium: 1 }));
    expect(gaps).toHaveLength(3);
    expect(gaps.some((g) => g.key === "sodium")).toBe(false);
  });
});

describe("suggestFor", () => {
  const gap = { key: "iron" as const, label: "Hierro", unit: "mg" as const, eaten: 6, min: 16, missing: 10 };
  const c = (foodId: string, iron: number | undefined, grams: number, origin: Candidate["origin"]): Candidate => ({ foodId, name: foodId, per100: iron == null ? {} : { iron }, grams, origin });
  it("recientes antes que catálogo aunque cubran menos; sin dato o 0 fuera; sin duplicados", () => {
    const out = suggestFor(gap, [c("lentejas", 3.3, 150, "recent"), c("hígado", 18, 100, "catalog"), c("pan", undefined, 50, "recent"), c("agua", 0, 100, "recent"), c("lentejas", 3.3, 150, "catalog")]);
    expect(out.map((s) => s.foodId)).toEqual(["lentejas", "hígado"]);
    expect(out[0]).toMatchObject({ origin: "recent", grams: 150, amount: 5, coversPct: 50 });
    expect(out[1]?.coversPct).toBe(100); // tope 100
  });
});
