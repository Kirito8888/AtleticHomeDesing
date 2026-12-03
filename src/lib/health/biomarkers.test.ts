import { describe, expect, it } from "vitest";

import { biomarkerDefSchema, chartValue, formatBiomarker, parseBiomarkerValue } from "./biomarkers";

describe("biometría propia (NC9)", () => {
  it("valida el valor según el tipo", () => {
    expect(parseBiomarkerValue("number", 12.3456)).toBe(12.346);
    expect(parseBiomarkerValue("number", "12")).toBeNull();
    expect(parseBiomarkerValue("number", Number.NaN)).toBeNull();
    expect(parseBiomarkerValue("number", 2e6)).toBeNull();
    expect(parseBiomarkerValue("bool", true)).toBe(true);
    expect(parseBiomarkerValue("bool", 1)).toBeNull();
    expect(parseBiomarkerValue("scale", 10)).toBe(10);
    expect(parseBiomarkerValue("scale", 0)).toBe(0);
    expect(parseBiomarkerValue("scale", 11)).toBeNull();
    expect(parseBiomarkerValue("scale", 5.5)).toBeNull();
    expect(parseBiomarkerValue("scale", -1)).toBeNull();
  });
  it("la definición recorta y solo conserva la unidad en los numéricos", () => {
    expect(biomarkerDefSchema.parse({ name: "  Glucosa ", unit: " mg/dl ", kind: "number" })).toEqual({ name: "Glucosa", unit: "mg/dl", kind: "number" });
    expect(biomarkerDefSchema.parse({ name: "Dolor", unit: "x", kind: "scale" }).unit).toBe("");
    expect(biomarkerDefSchema.safeParse({ name: " ", kind: "bool" }).success).toBe(false);
    expect(biomarkerDefSchema.safeParse({ name: "a", kind: "otro" }).success).toBe(false);
    expect(biomarkerDefSchema.safeParse({ name: "a", kind: "bool", extra: 1 }).success).toBe(false);
  });
  it("sí/no son 1/0 en la gráfica y se formatean", () => {
    expect(chartValue("bool", false)).toBe(0);
    expect(chartValue("scale", 7)).toBe(7);
    expect(formatBiomarker("bool", "", true)).toBe("Sí");
    expect(formatBiomarker("scale", "", 7)).toBe("7 / 10");
    expect(formatBiomarker("number", "mg/dl", 5.5)).toBe("5,5 mg/dl");
  });
});
