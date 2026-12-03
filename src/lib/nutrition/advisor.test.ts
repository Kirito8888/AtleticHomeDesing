import { describe, expect, it } from "vitest";

import { aiFacts } from "./advisor-facts";
import { redactAdvisorText } from "./advisor-redact";
import { type AdvisorInput, advisorTips } from "./advisor-rules";
import { direction, weeklyTrends, weekRanges } from "./trends";
import { renderNutritionReportHtml } from "./report-pdf";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";

const row = (key: string, label: string, avg: number | null, min: number | null, max: number | null, status: string) =>
  ({ key, label, unit: "mg", group: "minerals", kind: null, avg, target: min ?? max, pct: null, coverage: 100, min, max, source: null, status }) as never;
const base: AdvisorInput = { days: 7, logged: 5, missingRanges: ["sáb 5/12 – dom 6/12"], avg: { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 70 }, rows: [], eaLow: false };

describe("consejos por reglas", () => {
  it("sin registro: un solo aviso de datos insuficientes", () => {
    const t = advisorTips({ ...base, logged: 0, avg: null });
    expect(t).toHaveLength(1);
    expect(t[0].kind).toBe("nodata");
  });
  it("bajo y alto con dato; sin dato nunca es bajo", () => {
    const t = advisorTips({ ...base, rows: [row("iron", "Hierro", 8, 16, null, "low"), row("sodium", "Sodio", 3500, null, 2000, "high"), row("calcium", "Calcio", null, 950, null, "none")] });
    expect(t.map((x) => x.id).sort()).toEqual(["high:sodium", "low:iron"]);
    expect(t.find((x) => x.id === "low:iron")?.href).toBe("/nutrition/ricos-en?n=iron");
  });
  it("menos de 4 días registrados avisa y nombra los vacíos", () => {
    const t = advisorTips({ ...base, logged: 3 });
    expect(t[0].id).toBe("log");
    expect(t[0].text).toContain("sáb 5/12");
  });
  it("saturadas > 10 % de las kcal", () => {
    const t = advisorTips({ ...base, rows: [row("saturatedFat", "Grasas saturadas", 30, null, null, "none")] });
    expect(t.some((x) => x.id === "fat:saturated")).toBe(true);
  });
  it("la EA baja es solo de pantalla: no entra en los hechos de la IA", () => {
    const t = advisorTips({ ...base, eaLow: true });
    expect(t.some((x) => x.kind === "ea")).toBe(true);
    const f = aiFacts({ from: "2026-12-01", to: "2026-12-07", days: 7, logged: ["2026-12-01"], avg: base.avg, rows: [] }, t, { avgPerDay: 8000 });
    expect(JSON.stringify(f)).not.toMatch(/disponibilidad energ/i);
    expect(Object.keys(f).sort()).toEqual(["consejos", "media", "nutrientes", "pasosMediosPorDia", "rango"]);
  });
});

describe("redacción", () => {
  it("quita frases de recuperación y de salud cifrada", () => {
    const r = redactAdvisorText("Come más fibra. Tu sueño de 5 h empeora todo. Por tu ciclo conviene hierro. Bebe agua.");
    expect(r.removed).toBe(true);
    expect(r.text).toBe("Come más fibra. Bebe agua.");
  });
  it("texto limpio intacto", () => expect(redactAdvisorText("Come más fibra.")).toEqual({ text: "Come más fibra.", removed: false }));
});

describe("tendencias", () => {
  it("4 semanas, media por días con registro, vacías = null", () => {
    expect(weekRanges("2026-12-28")).toHaveLength(4);
    const w = weeklyTrends([{ date: "2026-12-28", kcal: 2000, proteinG: 100, carbsG: 200, fatG: 60, fiberG: null }, { date: "2026-12-27", kcal: 2200, proteinG: 120, carbsG: 220, fatG: 70, fiberG: null }], [null, null, null, 7000], "2026-12-28");
    expect(w[3].logged).toBe(2);
    expect(w[3].kcal).toBe(2100);
    expect(w[3].fiberG).toBeNull();
    expect(w[0].kcal).toBeNull();
    expect(w[3].steps).toBe(7000);
  });
  it("dirección con banda ±5 %", () => {
    expect(direction([2000, null, null, 2300])).toBe("sube");
    expect(direction([2000, 1950])).toBe("estable");
    expect(direction([2000, 1500])).toBe("baja");
    expect(direction([null, null, 2000, null])).toBe("sin datos");
  });
});

describe("informe PDF (HTML)", () => {
  const r = { from: "2026-12-01", to: "2026-12-07", days: 7, logged: ["2026-12-01"], missing: ["2026-12-02"], missingRanges: ["mié 2/12"], avg: base.avg, rows: [row("iron", "Hierro", 8, 16, null, "low"), row("calcium", "Calcio", null, 950, null, "none")], table: { by: "day" as const, periods: [{ key: "2026-12-01", label: "mar 1/12", days: 1, logged: 1, avg: base.avg }] } };
  it("lleva el aviso de autoría, nombra los días vacíos y no tiene URL ni datos de la instalación", () => {
    const html = renderNutritionReportHtml(r as never);
    expect(html).toContain(AUTHORSHIP_NOTICE);
    expect(html).toContain("mié 2/12");
    expect(html).toContain("Sin datos en el periodo: Calcio");
    expect(html).not.toMatch(/https?:\/\/|localhost|\b\d{1,3}(\.\d{1,3}){3}\b/);
  });
});
