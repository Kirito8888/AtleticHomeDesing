import { describe, expect, it } from "vitest";

import { parseCiqual, splitConstName } from "./ciqual";
import { convertUnit, parseAmount } from "./common";
import { ciqualFixture, usdaFixture } from "./reference-fixtures";
import { attribution, isLabSource } from "./sources";
import { parseUsda } from "./usda";

describe("fuentes de laboratorio", () => {
  it("la insignia solo es de CIQUAL y USDA", () => {
    expect(isLabSource("ciqual")).toBe(true);
    expect(isLabSource("usda")).toBe(true);
    for (const s of ["openfoodfacts", "own", "", null, undefined]) expect(isLabSource(s)).toBe(false);
  });
  it("atribución", () => {
    expect(attribution("ciqual", "2020")).toBe("Fuente: ANSES-CIQUAL 2020");
    expect(attribution("usda", "SR Legacy 2018-04")).toBe("Fuente: USDA FoodData Central (SR Legacy 2018-04)");
    expect(attribution("openfoodfacts")).toBeNull();
  });
});

describe("utilidades", () => {
  it("parseAmount: coma, «-», «<», texto → null; nunca 0", () => {
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount("0")).toBe(0);
    for (const s of ["", "-", "< 0,5", "traces", "abc", undefined]) expect(parseAmount(s)).toBeNull();
  });
  it("convertUnit entre g, mg y µg; unidad desconocida → null", () => {
    expect(convertUnit(1, "g", "mg")).toBe(1000);
    expect(convertUnit(2.5, "mg", "µg")).toBe(2500);
    expect(convertUnit(1500, "µg", "mg")).toBe(1.5);
    expect(convertUnit(1, "IU", "mg")).toBeNull();
  });
});

describe("CIQUAL", () => {
  it("separa nombre y unidad", () => {
    expect(splitConstName("Vitamin D (µg/100 g)")).toEqual({ base: "vitamin d", unit: "µg" });
    expect(splitConstName("Sin unidad")).toBeNull();
  });
  const r = parseCiqual(ciqualFixture(), "2020");
  const by = (ref: string) => r.foods.find((f) => f.sourceRef === ref)!;
  it("mapea macros y nutrientes con la unidad del catálogo", () => {
    const rice = by("90001");
    expect(rice).toMatchObject({ source: "ciqual", sourceVersion: "2020", name: "Rice, white, cooked", kcal: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3 });
    expect(rice.nutrients.fiber).toBe(0.4);
    expect(rice.nutrients.sodium).toBe(1.5);
  });
  it("«-» y «< x» = sin datos (clave ausente), «traces» = 0", () => {
    expect("vitaminD" in by("90001").nutrients).toBe(false);
    const lentil = by("90002");
    expect("calcium" in lentil.nutrients).toBe(false);
    expect(lentil.nutrients.vitaminC).toBe(0);
    expect(lentil.nutrients.iron).toBe(3.3);
  });
  it("una unidad inesperada salta el constituyente y se avisa", () => {
    expect(by("90001").nutrients.zinc).toBeUndefined();
    expect(r.skipped.some((s) => s.includes("Zinc") && s.includes("unidad"))).toBe(true);
  });
  it("un alimento sin ningún dato no se importa", () => {
    expect(r.foods.find((f) => f.sourceRef === "90004")).toBeUndefined();
  });
});

describe("USDA", () => {
  const r = parseUsda(usdaFixture(), "SR Legacy 2018-04");
  const by = (ref: string) => r.foods.find((f) => f.sourceRef === ref)!;
  it("solo Foundation y SR Legacy (no sub-muestras)", () => {
    expect(r.foods.map((f) => f.sourceRef).sort()).toEqual(["900001", "900002", "900004"]);
  });
  it("hidratos netos (sin la fibra) y el total por diferencia queda en raw", () => {
    const rice = by("900001");
    expect(rice.carbsG).toBe(27.77);
    expect(rice.raw).toMatchObject({ carbsByDifferenceG: 28.17, carbsNet: true });
    expect(rice.kcal).toBe(130);
    expect(rice.nutrients.fiber).toBe(0.4);
  });
  it("sin fibra no se resta nada y se anota", () => {
    const egg = by("900004");
    expect(egg.carbsG).toBe(0.72);
    expect(egg.raw).toMatchObject({ carbsNet: false });
    expect(egg.nutrients.vitaminD).toBe(2);
  });
  it("unidad distinta de la esperada (zinc en MCG) → se salta con aviso", () => {
    expect(by("900001").nutrients.zinc).toBeUndefined();
    expect(r.skipped.some((s) => s.includes("1095"))).toBe(true);
  });
  it("lo que no trae el alimento queda ausente, no 0", () => {
    expect("calcium" in by("900002").nutrients).toBe(false);
    expect(by("900002").nutrients.vitaminC).toBe(1.5);
  });
});
