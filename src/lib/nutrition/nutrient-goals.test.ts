import { describe, expect, it } from "vitest";

import { defaultGoal, defaultGoals, effectiveGoals, goalStatus, sanitizeGoals, withGoals } from "./nutrient-goals";
import { nutrientSummary } from "./nutrients";

describe("objetivos por nutriente (NC4)", () => {
  it("el defecto es la EFSA según el sexo y mujer si no hay sexo", () => {
    expect(defaultGoal("iron", "MALE").min).toBe(11);
    expect(defaultGoal("iron", "FEMALE").min).toBe(16);
    expect(defaultGoal("iron", null).min).toBe(16);
    expect(defaultGoal("iron", "MALE").max).toBeNull(); // sin UL: no se inventa
  });

  it("el sodio es un máximo y la vitamina D lleva mínimo y máximo (UL)", () => {
    expect(defaultGoal("sodium", "MALE")).toEqual({ min: null, max: 2000 });
    expect(defaultGoal("vitaminD", "FEMALE")).toEqual({ min: 15, max: 100 });
  });

  it("no pone máximo donde la EFSA solo lo da para suplementos", () => {
    for (const k of ["vitaminA", "magnesium", "folate", "niacin"] as const) expect(defaultGoal(k, "FEMALE").max).toBeNull();
    expect(defaultGoals("MALE").fiber).toEqual({ min: 25, max: null });
  });

  it("prioridad: propio > objetivo antiguo > EFSA", () => {
    const g = effectiveGoals({ calcium: { min: 1200, max: null } }, { calciumMg: 800, ironMg: 20, sodiumMg: 1500 }, "FEMALE");
    expect(g.calcium).toEqual({ min: 1200, max: null, source: "own" });
    expect(g.iron.min).toBe(20);
    expect(g.iron.source).toBe("own");
    expect(g.sodium).toEqual({ min: null, max: 1500, source: "own" });
    expect(g.zinc.source).toBe("efsa");
    expect(g.sugars.source).toBeNull();
  });

  it("sanea: claves ajenas, negativos, vacíos y mín. > máx. se descartan", () => {
    expect(sanitizeGoals({ iron: { min: 10, max: 5 }, nope: { min: 1 }, zinc: { min: -1, max: null }, calcium: { min: "1000,5", max: null }, copper: {}, selenium: { min: 50, max: 100 } })).toEqual({
      calcium: { min: 1000.5, max: null },
      selenium: { min: 50, max: 100 },
    });
    expect(sanitizeGoals([1, 2])).toEqual({});
    expect(sanitizeGoals(null)).toEqual({});
  });

  it("estado: sin dato nunca es «bajo»", () => {
    expect(goalStatus(null, { min: 10, max: null })).toBe("none");
    expect(goalStatus(5, { min: 10, max: null })).toBe("low");
    expect(goalStatus(12, { min: 10, max: 20 })).toBe("ok");
    expect(goalStatus(25, { min: 10, max: 20 })).toBe("high");
    expect(goalStatus(5, { min: null, max: null })).toBe("none");
  });

  it("withGoals añade mín., máx. y estado a las filas", () => {
    const rows = nutrientSummary([{ date: "2026-11-20", nutrients: { iron: 8, sodium: 3000 } }], {});
    const out = withGoals(rows, effectiveGoals({}, {}, "FEMALE"));
    expect(out.find((r) => r.key === "iron")).toMatchObject({ min: 16, status: "low", source: "efsa" });
    expect(out.find((r) => r.key === "sodium")).toMatchObject({ max: 2000, status: "high" });
    expect(out.find((r) => r.key === "zinc")).toMatchObject({ avg: null, status: "none" });
  });
});
