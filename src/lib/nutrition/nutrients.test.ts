import { describe, expect, it } from "vitest";

import { normalizeOffProduct } from "./openfoodfacts";
import { entryNutrients, foodNutrients, legacyEntryColumns, netCarbs, NUTRIENTS, nutrientsFromOff, nutrientSummary, nutrientTargets, sanitizeNutrients, scaleNutrients } from "./nutrients";

describe("catálogo de nutrientes (NC1)", () => {
  it("cada clave de OFF aparece una sola vez y todas las unidades son g, mg o µg", () => {
    const offs = Object.values(NUTRIENTS).map((d) => ("off" in d ? d.off : null)).filter(Boolean);
    expect(new Set(offs).size).toBe(offs.length);
    for (const d of Object.values(NUTRIENTS)) expect(["g", "mg", "µg"]).toContain(d.unit);
    expect(Object.keys(NUTRIENTS).length).toBeGreaterThanOrEqual(45);
  });

  it("mapea los nutriments de OFF (en g) a la unidad del catálogo y solo los que vienen", () => {
    const m = nutrientsFromOff({ "vitamin-c_100g": 0.06, "vitamin-a_100g": 0.00012, "vitamin-b12_100g": "0.0000025", calcium_100g: 0.12, sugars_100g: 4.7, fiber_100g: 0, "energy-kcal_100g": 50, "zinc_100g": -1, "starch_100g": 250 });
    expect(m).toEqual({ vitaminC: 60, vitaminA: 120, vitaminB12: 2.5, calcium: 120, sugars: 4.7, fiber: 0 });
    // Sin dato no hay clave: nunca 0 inventado
    expect(m.iron).toBeUndefined();
    expect(nutrientsFromOff(undefined)).toEqual({});
  });

  it("si falta el sodio, se deduce de la sal (sal = sodio × 2,5)", () => {
    expect(nutrientsFromOff({ salt_100g: 1 })).toEqual({ salt: 1, sodium: 400 });
    expect(nutrientsFromOff({ salt_100g: 1, sodium_100g: 0.3 }).sodium).toBe(300);
  });

  it("normalizeOffProduct no resta la fibra a los hidratos (UE: ya son netos) y añade los nutrientes", () => {
    const f = normalizeOffProduct({ product_name: "Pan", nutriments: { carbohydrates_100g: 45, fiber_100g: 6, "vitamin-b1_100g": 0.0003 } })!;
    expect(f.carbsPer100g).toBe(45);
    expect(f.nutrients).toEqual({ fiber: 6, thiamin: 0.3 });
  });

  it("el ayudante de lectura combina JSON y columnas antiguas (el JSON manda) y descarta lo que no es del catálogo", () => {
    expect(foodNutrients({ nutrients: { vitaminC: 10, iron: 1, rara: 5 }, ironPer100g: 2, calciumPer100g: 30, b12Per100g: null })).toEqual({ vitaminC: 10, iron: 1, calcium: 30 });
    expect(entryNutrients({ nutrients: null, fiberG: 3, sugarsG: null, ironMg: 1.2 })).toEqual({ fiber: 3, iron: 1.2 });
    expect(sanitizeNutrients([1, 2])).toEqual({});
    expect(sanitizeNutrients({ fiber: "x", sugars: -1, iron: 2 })).toEqual({ iron: 2 });
  });

  it("escala a la cantidad comida y rellena las columnas antiguas con null si falta (nunca 0)", () => {
    const n = scaleNutrients({ vitaminC: 60, calcium: 120 }, 250);
    expect(n).toEqual({ vitaminC: 150, calcium: 300 });
    expect(legacyEntryColumns(n)).toMatchObject({ calciumMg: 300, ironMg: null, sugarsG: null, fiberG: null });
  });

  it("netos: solo se resta la fibra si la etiqueta la incluye y se conoce", () => {
    expect(netCarbs(30, 5)).toBe(30);
    expect(netCarbs(30, 5, true)).toBe(25);
    expect(netCarbs(30, null, true)).toBe(30);
    expect(netCarbs(3, 5, true)).toBe(0);
  });

  it("resumen: «sin datos» (null) si ninguna toma lo trae; media por días con algo anotado", () => {
    const rows = nutrientSummary(
      [
        { date: "2026-10-01", nutrients: { calcium: 500, vitaminC: 30 } },
        { date: "2026-10-01", nutrients: { iron: 3 } },
        { date: "2026-10-02", nutrients: { calcium: 700 } },
      ],
      nutrientTargets({}, "FEMALE"),
    );
    const by = (k: string) => rows.find((r) => r.key === k)!;
    expect(by("calcium")).toMatchObject({ avg: 600, target: 950, pct: 63, coverage: 67 });
    expect(by("vitaminC")).toMatchObject({ avg: 15, target: 95 });
    expect(by("vitaminK")).toMatchObject({ avg: null, pct: null, coverage: 0 });
  });

  it("objetivos: los propios (claves antiguas) ganan; el resto, la referencia por sexo; sin referencia no hay objetivo", () => {
    const t = nutrientTargets({ calciumMg: 1200 }, "MALE");
    expect(t.calcium).toBe(1200);
    expect(t.vitaminC).toBe(110);
    expect(nutrientTargets({}, null).vitaminC).toBe(95);
    expect(t.caffeine).toBeUndefined();
  });
});
