import { describe, expect, it } from "vitest";

import { formatGlucose, glucoseSummaryText, summarizeGlucose } from "./glucose";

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
