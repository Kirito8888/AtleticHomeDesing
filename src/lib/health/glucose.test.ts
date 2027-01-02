import { describe, expect, it } from "vitest";

import { formatGlucose, glucoseSummaryText, glucoseToMgdl, glucoseValue, summarizeGlucose } from "./glucose";

describe("glucosa · lectura", () => {
  it("convierte solo para mostrar", () => {
    expect(formatGlucose(97.3, "mmol")).toBe("5,4 mmol/L");
    expect(formatGlucose(97.3, "mgdl")).toBe("97 mg/dL");
  });
  it("sin banda propia no dice «dentro de rango»", () => {
    const s = summarizeGlucose([80, 100, 160], null);
    expect(s.inRangePct).toBeNull();
    expect(glucoseSummaryText(s, "mgdl")).not.toMatch(/dentro/);
    expect(summarizeGlucose([80, 100, 160], { lowMgdl: 70, highMgdl: 140 }).inRangePct).toBe(67);
  });
  it("sin datos: texto claro, nunca 0", () => {
    expect(glucoseSummaryText(summarizeGlucose([], null), "mgdl")).toMatch(/Sin datos/);
  });
});

describe("glucosa · de la unidad de lectura a mg/dL", () => {
  it("convierte mmol/L y la vuelta enseña lo mismo que se escribió", () => {
    expect(glucoseToMgdl(70, "mgdl")).toBe(70);
    expect(glucoseToMgdl(3.9, "mmol")).toBe(70.3);
    expect(glucoseValue(glucoseToMgdl(3.9, "mmol"), "mmol")).toBe(3.9);
  });
});
