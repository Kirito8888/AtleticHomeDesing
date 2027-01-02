import { describe, expect, it } from "vitest";

import { BIA_LABEL } from "@/lib/health/bia-chart";

import { buildPanels, type ChartInput, dailyNutrition, type Metric, nutrientsWithData, panelTable } from "./build";
import { chartRange, sanitizeRange, sanitizeSelection } from "./series";

const metric = (date: string, o: Partial<Metric> = {}): Metric => ({ date, sleepHours: null, hrvRmssdMs: null, hrvSdnnMs: null, restingHr: null, bodyWeightKg: null, bodyFatPct: null, leanMassKg: null, bodyCompSource: null, readinessScore: null, fatigue: null, stress: null, mood: null, ...o });
const base = (o: Partial<ChartInput> = {}): ChartInput => ({ from: "2026-11-01", to: "2026-11-07", meals: [], metrics: [], isak: [], ...o });

describe("sanitizeSelection / sanitizeRange", () => {
  it("descarta ids desconocidos y repetidos y ordena según el catálogo", () => {
    expect(sanitizeSelection(["sleep", "n:iron", "xx", "macros", "sleep", "n:nope"])).toEqual(["macros", "sleep", "n:iron"]);
    expect(sanitizeSelection("macros")).toEqual([]);
  });
  it("rango fuera del catálogo → 30", () => {
    expect(sanitizeRange("90")).toBe(90);
    expect(sanitizeRange("5")).toBe(30);
  });
});

describe("dailyNutrition", () => {
  it("suma por día y deja ausente el nutriente que ninguna toma trae (nunca 0)", () => {
    const m = dailyNutrition([
      { date: "2026-11-01", kcal: 100, proteinG: 10, carbsG: 5, fatG: 1, nutrients: { iron: 1.5 } },
      { date: "2026-11-01", kcal: 200, proteinG: 20, carbsG: 5, fatG: 2, nutrients: { iron: 0.5, fiber: 3 } },
    ]);
    const d = m.get("2026-11-01")!;
    expect(d.kcal).toBe(300);
    expect(d.nutrients.iron).toBe(2);
    expect(d.nutrients.calcium).toBeUndefined();
  });
  it("solo ofrece nutrientes con datos", () => {
    expect(nutrientsWithData([{ date: "x", kcal: 1, proteinG: 0, carbsG: 0, fatG: 0, nutrients: { iron: 1 } }])).toEqual(["iron"]);
    expect(nutrientsWithData([])).toEqual([]);
  });
});

describe("buildPanels", () => {
  it("un día sin tomas es null, no 0; un nutriente sin datos deja el panel vacío", () => {
    const meals = [{ date: "2026-11-02", kcal: 500, proteinG: 30, carbsG: 50, fatG: 10, nutrients: { iron: 2 } }];
    const [macros, iron, zinc] = buildPanels(["macros", "n:iron", "n:zinc"], base({ meals }));
    expect(macros.rows[0]).toMatchObject({ date: "2026-11-01", protein: null });
    expect(macros.rows[1]).toMatchObject({ protein: 30, carbs: 50, fat: 10 });
    expect(iron.rows[1].v).toBe(2);
    expect(zinc.empty).toBe(true);
    expect(zinc.summary).toBe("Sin datos en este periodo.");
  });
  it("la VFC rMSSD y la SDNN van en paneles distintos", () => {
    const ps = buildPanels(["hrvRmssd", "hrvSdnn"], base({ metrics: [metric("2026-11-01", { hrvRmssdMs: 60, hrvSdnnMs: 45 })] }));
    expect(ps.map((p) => p.id)).toEqual(["hrvRmssd", "hrvSdnn"]);
    expect(ps[0].rows[0].v).toBe(60);
    expect(ps[1].rows[0].v).toBe(45);
  });
  it("báscula (APPLE_BIA), anotada a mano e ISAK son series distintas y nunca se mezclan", () => {
    const metrics = [
      metric("2026-11-01", { bodyFatPct: 20, bodyCompSource: "APPLE_BIA" }),
      metric("2026-11-02", { bodyFatPct: 22, bodyCompSource: "APPLE_BIA" }),
      metric("2026-11-03", { bodyFatPct: 30, bodyCompSource: "MANUAL" }),
      metric("2026-11-04", { bodyFatPct: 31, bodyCompSource: null }),
    ];
    const [p] = buildPanels(["bodyFat"], base({ metrics, isak: [{ date: "2026-11-03", fatPct: 15, leanKg: 60 }] }));
    const byDate = Object.fromEntries(p.rows.map((r) => [r.date, r]));
    expect(byDate["2026-11-02"].bia).toBe(21);
    expect(byDate["2026-11-02"].band).toEqual([19, 23]);
    // lo anotado a mano no entra en la media ni en la banda de la báscula
    expect(byDate["2026-11-03"].bia).toBeNull();
    expect(byDate["2026-11-03"].band).toBeNull();
    expect(byDate["2026-11-03"].manual).toBe(30);
    expect(byDate["2026-11-04"].manual).toBe(31);
    expect(byDate["2026-11-03"].isak).toBe(15);
    expect(byDate["2026-11-02"].isak).toBeNull();
    expect(p.series.map((s) => s.label)).toContain(BIA_LABEL);
    expect(p.series.find((s) => s.key === "isak")!.mark).toBe("points");
    expect(p.series.find((s) => s.key === "bia")!.mark).toBe("dashed");
    expect(p.band!.label).toBe("Banda ±2 puntos");
  });
  it("la media de la báscula usa los 6 días anteriores al rango", () => {
    const metrics = [metric("2026-10-30", { bodyFatPct: 18, bodyCompSource: "APPLE_BIA" }), metric("2026-11-01", { bodyFatPct: 20, bodyCompSource: "APPLE_BIA" })];
    const [p] = buildPanels(["bodyFat"], base({ metrics }));
    expect(p.rows[0].bia).toBe(19);
  });
  it("sin ISAK (isak = null, no es la dueña o no hay clave) no hay serie ISAK y el panel lo dice", () => {
    const [p] = buildPanels(["bodyFat", "leanMass"], base({ isak: null, metrics: [metric("2026-11-01", { bodyFatPct: 20, bodyCompSource: "APPLE_BIA" })] }));
    expect(p.rows.every((r) => r.isak === null)).toBe(true);
    expect(p.note).toMatch(/cifrad/);
  });
  it("masa magra: banda de ±2 kg y el ISAK como masa libre de grasa aparte", () => {
    const [p] = buildPanels(["leanMass"], base({ metrics: [metric("2026-11-01", { leanMassKg: 60, bodyCompSource: "APPLE_BIA" })], isak: [{ date: "2026-11-01", fatPct: 15, leanKg: 62 }] }));
    expect(p.rows[0]).toMatchObject({ bia: 60, band: [58, 62], isak: 62 });
    expect(p.band!.label).toBe("Banda ±2 kg");
  });
});

describe("panelTable", () => {
  it("una columna por serie, ISAK y báscula separadas, «—» sin dato y recientes primero", () => {
    const metrics = [metric("2026-11-01", { bodyFatPct: 20, bodyCompSource: "APPLE_BIA" })];
    const [p] = buildPanels(["bodyFat"], base({ metrics, isak: [{ date: "2026-11-02", fatPct: 15, leanKg: 60 }] }));
    const t = panelTable(p);
    expect(t.columns).toEqual(["Fecha", BIA_LABEL, "ISAK (grasa %)", "Grasa anotada a mano", "Banda ±2 puntos"]);
    expect(t.rows).toHaveLength(2);
    expect(t.rows[0].slice(1)).toEqual(["—", "15", "—", "—"]);
    expect(t.rows[1].slice(2)).toEqual(["—", "—", "18–22"]);
  });
});

describe("chartRange", () => {
  it("preset, invertido, futuro y tope de 366 días", () => {
    expect(chartRange(undefined, undefined, "2026-11-30", 7)).toEqual({ from: "2026-11-24", to: "2026-11-30", custom: false });
    expect(chartRange("2026-11-10", "2026-11-01", "2026-11-30", 7)).toMatchObject({ from: "2026-11-01", to: "2026-11-10", custom: true });
    expect(chartRange(undefined, "2027-01-01", "2026-11-30", 7).to).toBe("2026-11-30");
    expect(chartRange("2020-01-01", "2026-11-30", "2026-11-30", 7).from).toBe("2025-11-30");
  });
});

describe("NC9 · marcadores propios (cifrados)", () => {
  const bio = (kind: "number" | "bool" | "scale", points: { date: string; value: number | boolean }[]) => [{ id: "b1", name: "Marcador", unit: kind === "number" ? "u" : "", kind, points }];
  it("un panel por marcador: sin dato = null, nunca 0, y los huecos no se unen", () => {
    const [p] = buildPanels(["bio:b1"], base({ biomarkers: bio("number", [{ date: "2026-11-02", value: 5 }]) }));
    expect(p.title).toContain("Marcador");
    expect(p.rows.map((r) => r.v)).toEqual([null, 5, null, null, null, null, null]);
    expect(p.series[0].connect).toBe(false);
  });
  it("sí/no: puntos 1/0 y resumen en texto", () => {
    const [p] = buildPanels(["bio:b1"], base({ biomarkers: bio("bool", [{ date: "2026-11-02", value: true }, { date: "2026-11-03", value: false }]) }));
    expect(p.series[0].mark).toBe("points");
    expect(p.summary).toBe("Marcador: sí en 1 de 2 días con dato.");
  });
  it("sin clave (null), de otra persona o inexistente: no hay panel; el id se sanea", () => {
    expect(buildPanels(["bio:b1"], base({ biomarkers: null }))).toEqual([]);
    expect(buildPanels(["bio:otro"], base({ biomarkers: bio("scale", []) }))).toEqual([]);
    expect(sanitizeSelection(["bio:b1", "bio:../x", "sleep"])).toEqual(["sleep", "bio:b1"]);
  });
});

describe("NC10 · paneles de series de Apple Salud", () => {
  const base = { from: "2026-11-01", to: "2026-11-03", meals: [], metrics: [], isak: null };
  const dz = { steps: null, hrAvg: null, hrMin: null, hrMax: null, tempC: null, respRate: null, spo2Avg: null, glucoseAvg: null, glucoseMin: null, glucoseMax: null, activeKcal: null, basalKcal: null };
  it("sin dato = null (nunca 0) y glucosa con media, mínima y máxima", () => {
    const panels = buildPanels(["steps", "glucose", "appleEnergy"], { ...base, daily: [{ ...dz, date: "2026-11-02", steps: 9000, glucoseAvg: 100, glucoseMin: 80, glucoseMax: 150, activeKcal: 500, basalKcal: 1700 }] });
    const steps = panels.find((p) => p.id === "steps")!;
    expect(steps.rows.map((r) => r.v)).toEqual([null, 9000, null]);
    const g = panels.find((p) => p.id === "glucose")!;
    expect(g.series).toHaveLength(3);
    expect(g.rows[1]).toMatchObject({ s0: 100, s1: 80, s2: 150 });
    expect(g.rows[0].s0).toBeNull();
    expect(panels.find((p) => p.id === "appleEnergy")!.series.map((s) => s.label)).toEqual(["Activa", "Basal"]);
  });
  it("la glucosa sale en la unidad elegida", () => {
    const [g] = buildPanels(["glucose"], { ...base, glucose: { label: "mmol/L", read: (v) => Math.round((v / 18.016) * 10) / 10 }, daily: [{ ...dz, date: "2026-11-02", glucoseAvg: 100, glucoseMin: 80, glucoseMax: 150 }] });
    expect(g.title).toBe("Glucosa del día (mmol/L)");
    expect(g.rows[1]).toMatchObject({ s0: 5.6, s1: 4.4, s2: 8.3 });
    expect(g.rows[0].s0).toBeNull();
  });
  it("sin ninguna fila el panel sale vacío", () => {
    expect(buildPanels(["spo2"], { ...base, daily: [] })[0].empty).toBe(true);
  });
});
