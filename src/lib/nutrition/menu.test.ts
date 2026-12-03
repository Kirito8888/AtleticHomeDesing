// v3.6 NC13 · Lógica pura de los menús: esquemas, macros por día, fechas y estado.
import { describe, expect, it } from "vitest";

import { daysToApply, itemMacros, menuDayDate, menuDayMacros, menuDraftSchema, menuPayloadSchema, menuSummary, nextStatus, type MenuPayload } from "./menu";

const food = { name: "Arroz", brand: null, kcalPer100g: 350, proteinPer100g: 7, carbsPer100g: 78, fatPer100g: 1, nutrients: {} };
const payload: MenuPayload = {
  recipes: { r1: { name: "Tortilla", servings: 2, items: [{ name: "Huevo", grams: 200, kcal100: 150, protein100: 12, carbs100: 1, fat100: 10 }] } },
  foods: { f1: { common: null, food } },
  days: [
    { meals: { LUNCH: [{ kind: "RECIPE", ref: "r1", servings: 1 }, { kind: "FOOD", ref: "f1", grams: 100 }] } },
    { meals: { DINNER: [{ kind: "FOOD", ref: "f1", grams: 50 }] } },
    { meals: {} },
  ],
};

describe("menuDraftSchema", () => {
  it("acepta días con recetas y alimentos y rechaza comidas desconocidas, gramos 0 o más de 14 días", () => {
    const ok = { name: "Semana 1", days: [{ meals: { LUNCH: [{ kind: "RECIPE", recipeId: "a" }, { kind: "FOOD", foodId: "b", grams: 80 }] } }] };
    expect(menuDraftSchema.parse(ok).days[0].meals.LUNCH?.[0]).toMatchObject({ servings: 1 });
    expect(menuDraftSchema.safeParse({ ...ok, days: [{ meals: { BRUNCH: [] } }] }).success).toBe(false);
    expect(menuDraftSchema.safeParse({ ...ok, days: [{ meals: { LUNCH: [{ kind: "FOOD", foodId: "b", grams: 0 }] } }] }).success).toBe(false);
    expect(menuDraftSchema.safeParse({ ...ok, days: Array.from({ length: 15 }, () => ({ meals: {} })) }).success).toBe(false);
    expect(menuDraftSchema.safeParse({ ...ok, days: [] }).success).toBe(false);
  });
  it("el payload valida su propia forma", () => {
    expect(menuPayloadSchema.safeParse(payload).success).toBe(true);
  });
});

describe("macros del menú", () => {
  it("receta por ración y alimento por gramos", () => {
    expect(itemMacros(payload, { kind: "FOOD", ref: "f1", grams: 100 })).toMatchObject({ kcal: 350, proteinG: 7 });
    // Tortilla: 200 g × 150 kcal/100 g = 300 kcal en total, 2 raciones → 150 por ración
    expect(itemMacros(payload, { kind: "RECIPE", ref: "r1", servings: 2 })?.kcal).toBe(300);
    expect(menuDayMacros(payload, 0)).toEqual({ kcal: 500, proteinG: 19, carbsG: 79, fatG: 11 });
  });
  it("un día vacío o inexistente es null, nunca 0", () => {
    expect(menuDayMacros(payload, 2)).toBeNull();
    expect(menuDayMacros(payload, 9)).toBeNull();
    expect(itemMacros(payload, { kind: "FOOD", ref: "nope", grams: 10 })).toBeNull();
  });
});

describe("fechas, estado y días por aplicar", () => {
  it("el día N cae en la fecha de inicio + N", () => {
    expect(menuDayDate("2026-12-28", 0)).toBe("2026-12-28");
    expect(menuDayDate("2026-12-28", 5)).toBe("2027-01-02");
  });
  it("nextStatus: parcial hasta completar", () => {
    expect(nextStatus(3, [])).toBe("SENT");
    expect(nextStatus(3, [0])).toBe("PARTIAL");
    expect(nextStatus(3, [0, 1, 1])).toBe("PARTIAL");
    expect(nextStatus(3, [2, 0, 1])).toBe("ACCEPTED");
  });
  it("daysToApply salta lo aceptado, lo repetido y lo que no existe", () => {
    expect(daysToApply(3, [])).toEqual([0, 1, 2]);
    expect(daysToApply(3, [1])).toEqual([0, 2]);
    expect(daysToApply(3, [1], [1, 2, 2, 7, -1])).toEqual([2]);
    expect(daysToApply(2, [0, 1])).toEqual([]);
  });
  it("resumen legible", () => {
    expect(menuSummary(payload)).toBe("3 días · 1 receta · 2 alimentos");
  });
});
