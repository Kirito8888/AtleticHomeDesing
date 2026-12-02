// v3.4 NC3 · Normalización de lo que la IA local lee de una etiqueta (ración → 100 g, kJ, claves raras, imposibles).
import { describe, expect, it } from "vitest";

import { normalizeLabel } from "./label-normalize";
import { onlyUrl, stripUrls } from "./recipe-text";

describe("normalizeLabel", () => {
  it("por 100 g queda igual y no inventa lo que falta", () => {
    const d = normalizeLabel({ basis: "100g", kcal: 250, protein: 10, carbs: 30, fat: 9, nutrients: { sugars: 5, vitaminC: 12 } });
    expect(d).toMatchObject({ kcal: 250, protein: 10, carbs: 30, fat: 9, nutrients: { sugars: 5, vitaminC: 12 }, labelIncludesFiber: false, warnings: [] });
    expect(d.nutrients.fiber).toBeUndefined();
  });

  it("por ración se convierte a 100 g con su peso y lo avisa", () => {
    const d = normalizeLabel({ basis: "serving", servingG: 40, kcal: 100, protein: 4, carbs: 20, fat: 1, nutrients: { fiber: 2 } });
    expect(d).toMatchObject({ kcal: 250, protein: 10, carbs: 50, fat: 2.5, nutrients: { fiber: 5 } });
    expect(d.warnings.join(" ")).toContain("convertida a 100 g");
  });

  it("por ración sin peso: no convierte y avisa", () => {
    const d = normalizeLabel({ basis: "serving", kcal: 100, carbs: 20 });
    expect(d.kcal).toBe(100);
    expect(d.warnings.join(" ")).toContain("NO están convertidos");
  });

  it("kJ → kcal solo si falta kcal", () => {
    expect(normalizeLabel({ basis: "100g", kJ: 1046 }).kcal).toBe(250);
    expect(normalizeLabel({ basis: "100g", kcal: 200, kJ: 1046 }).kcal).toBe(200);
  });

  it("descarta claves desconocidas, negativos e imposibles; sodio desde la sal", () => {
    const d = normalizeLabel({ basis: "100g", kcal: 5000, carbs: 300, nutrients: { sugars: -3, inventada: 4, salt: 1.25, calcium: 120 } as never });
    expect(d.kcal).toBeNull();
    expect(d.carbs).toBeNull();
    expect(d.nutrients).toEqual({ salt: 1.25, calcium: 120, sodium: 500 });
    expect(d.warnings.length).toBeGreaterThan(0);
  });

  it("la casilla de fibra solo si la IA dice que los hidratos la incluyen", () => {
    expect(normalizeLabel({ basis: "100g", carbsIncludeFiber: true }).labelIncludesFiber).toBe(true);
    expect(normalizeLabel({ basis: "100g", carbsIncludeFiber: null }).labelIncludesFiber).toBe(false);
  });
});

describe("texto de receta: nada de URL", () => {
  it("stripUrls quita enlaces (http, https y www)", () => {
    expect(stripUrls("Mira https://ejemplo.test/receta?x=1 y www.otra.test/a, vale")).toBe("Mira [enlace] y [enlace], vale");
  });
  it("onlyUrl detecta un texto que es solo un enlace", () => {
    expect(onlyUrl("https://ejemplo.test/receta")).toBe(true);
    expect(onlyUrl("  www.ejemplo.test/a  https://b.test ")).toBe(true);
    expect(onlyUrl("200 g de arroz https://ejemplo.test")).toBe(false);
    expect(onlyUrl("arroz")).toBe(false);
  });
});
