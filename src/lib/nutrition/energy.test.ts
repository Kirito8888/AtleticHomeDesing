import { describe, expect, it } from "vitest";

import { bmr, calibrationDraft, dayEnergy, dayMacros, DEFAULT_MACRO_GKG, DEFAULT_MACRO_PCT, keytelKcalPerMin, pickDaySessions, type SessionEnergyInput, sessionMet, sessionNetKcal, weekSummary, neatFactorFor } from "./energy";

const sess = (o: Partial<SessionEnergyInput> = {}): SessionEnergyInput => ({
  id: "s", title: "Sesión", status: "COMPLETED", type: "TRACK", modality: "RUN", durationSec: 3600, sessionRpe: null, distanceM: null, hrAvg: null, kcal: null, kcalFrom: "manual", ...o,
});
const P = { weightKg: 70, age: 30, sex: "MALE" as const, bmrKcal: 1700 };

describe("bmr", () => {
  it("Mifflin-St Jeor, varón de 30 años, 70 kg, 175 cm = 1649", () => {
    const r = bmr({ sex: "MALE", heightCm: 175, weightKg: 70, age: 30 });
    expect(r.kcal).toBe(1649);
    expect(r.method).toBe("mifflin");
  });
  it("Mifflin-St Jeor, mujer de 30 años, 60 kg, 165 cm = 1320", () => {
    expect(bmr({ sex: "FEMALE", heightCm: 165, weightKg: 60, age: 30 }).kcal).toBe(1320);
  });
  it("Cunningham con masa magra: 500 + 22 × MM", () => {
    const r = bmr({ sex: "MALE", heightCm: 175, weightKg: 70, age: 30, leanMassKg: 60 });
    expect(r.kcal).toBe(1820);
    expect(r.method).toBe("cunningham");
  });
  it("si falta un dato no inventa: dice cuáles", () => {
    const r = bmr({ sex: null, heightCm: 175, weightKg: null, age: 30 });
    expect(r.kcal).toBeNull();
    expect(r.missing).toEqual(["peso", "sexo"]);
  });
  it("sexo «otro»: media de constantes y aviso", () => {
    const r = bmr({ sex: "OTHER", heightCm: 175, weightKg: 70, age: 30 });
    expect(r.kcal).toBe(Math.round(10 * 70 + 6.25 * 175 - 5 * 30 - 78));
    expect(r.note).toMatch(/otro/);
  });
});

describe("sesiones", () => {
  it("las kcal del reloj mandan (activas)", () => {
    const r = sessionNetKcal(sess({ kcal: 520, kcalFrom: "device" }), P);
    expect(r).toMatchObject({ kcal: 520, source: "device" });
  });
  it("con FC usa Keytel y resta el basal de esas horas", () => {
    const gross = keytelKcalPerMin(150, 70, 30, "MALE") * 60;
    const r = sessionNetKcal(sess({ hrAvg: 150 }), P);
    expect(r.source).toBe("hr");
    expect(r.kcal).toBe(Math.round(gross - (1700 / 1440) * 60));
  });
  it("sin FC cae a MET: (MET − 1) × kg × h", () => {
    const r = sessionNetKcal(sess({ type: "STRENGTH", modality: null }), P);
    expect(r).toMatchObject({ source: "met", kcal: Math.round((5 - 1) * 70 * 1) });
  });
  it("correr: el MET sale de la velocidad (10 km/h → 10)", () => {
    expect(sessionMet({ type: "TRACK", modality: "RUN", durationSec: 3600, distanceM: 10_000, sessionRpe: null })).toBe(10);
  });
  it("el RPE modula el MET", () => {
    const lo = sessionMet({ type: "STRENGTH", modality: null, durationSec: 3600, distanceM: null, sessionRpe: 3 });
    const hi = sessionMet({ type: "STRENGTH", modality: null, durationSec: 3600, distanceM: null, sessionRpe: 9 });
    expect(hi).toBeGreaterThan(lo);
  });
  it("sin duración: 0 y aviso; sin peso: 0 y aviso", () => {
    expect(sessionNetKcal(sess({ durationSec: null }), P)).toMatchObject({ kcal: 0, source: "none" });
    expect(sessionNetKcal(sess(), { ...P, weightKg: null }).warning).toMatch(/peso/);
  });
  it("una planificada no usa kcal ni FC", () => {
    expect(sessionNetKcal(sess({ status: "PLANNED", kcal: 900, hrAvg: 170 }), P).source).toBe("met");
  });
  it("las hechas sustituyen a las planificadas del día", () => {
    const planned = sessionNetKcal(sess({ id: "p", status: "PLANNED" }), P);
    const done = sessionNetKcal(sess({ id: "d", kcal: 300 }), P);
    expect(pickDaySessions([planned, done]).map((s) => s.id)).toEqual(["d"]);
    expect(pickDaySessions([planned]).map((s) => s.id)).toEqual(["p"]);
  });
});

describe("dayEnergy", () => {
  it("basal × actividad × calibración + sesiones, y ajuste de la meta con tope", () => {
    const sessions = [sessionNetKcal(sess({ kcal: 500 }), P)];
    const m = dayEnergy({ bmr: 1700, neatFactor: 1.45, calibration: 1, sessions, goal: "lose", age: 30 });
    expect(m.baseKcal).toBe(Math.round(1700 * 1.45));
    expect(m.sessionsKcal).toBe(500);
    expect(m.adjustKcal).toBe(-300);
    expect(m.targetKcal).toBe(Math.round((1700 * 1.45 + 500 - 300) / 10) * 10);
  });
  it("menor de 18: solo mantener", () => {
    expect(dayEnergy({ bmr: 1500, neatFactor: 1.45, calibration: 1, sessions: [], goal: "lose", age: 16 }).adjustKcal).toBe(0);
  });
});

describe("calibración", () => {
  it("sin estimación observada: aún calibrando", () => {
    expect(calibrationDraft({ observedKcal: null, avgBaseAt1: 2400, avgSessionsKcal: 300, current: 1 }).status).toBe("none");
  });
  it("se mueve como mucho 0,05 por semana", () => {
    const d = calibrationDraft({ observedKcal: 3300, avgBaseAt1: 2400, avgSessionsKcal: 300, current: 1 });
    expect(d).toMatchObject({ status: "draft", from: 1, to: 1.05, capped: true });
  });
  it("se acota a 0,85–1,15", () => {
    const d = calibrationDraft({ observedKcal: 6000, avgBaseAt1: 2400, avgSessionsKcal: 0, current: 1.14 });
    expect(d).toMatchObject({ status: "draft", to: 1.15 });
  });
  it("si ya encaja, no propone nada", () => {
    expect(calibrationDraft({ observedKcal: 2700, avgBaseAt1: 2400, avgSessionsKcal: 300, current: 1 }).status).toBe("none");
  });
});

describe("macros", () => {
  it("% de las kcal del día", () => {
    const r = dayMacros({ mode: "percent", kcal: 2500, weightKg: 70, kind: "easy", pct: DEFAULT_MACRO_PCT, gkg: DEFAULT_MACRO_GKG });
    expect(r).toMatchObject({ proteinG: 125, carbsG: 313, fatG: 83 });
  });
  it("avisa de proteína baja y de grasa < 20 %", () => {
    const r = dayMacros({ mode: "percent", kcal: 2500, weightKg: 90, kind: "easy", pct: { proteinPct: 10, carbsPct: 75, fatPct: 15 }, gkg: DEFAULT_MACRO_GKG });
    expect(r.warnings.length).toBe(2);
  });
  it("g/kg: proteína e hidratos por kg, grasa el resto", () => {
    const r = dayMacros({ mode: "gkg", kcal: 3300, weightKg: 70, kind: "high", pct: DEFAULT_MACRO_PCT, gkg: DEFAULT_MACRO_GKG });
    expect(r).toMatchObject({ proteinG: 126, carbsG: 490 });
    expect(r.fatG).toBe(Math.round((3300 - 126 * 4 - 490 * 4) / 9));
    expect(r.warnings).toEqual([]);
  });
  it("g/kg: si no cabe, recorta hidratos y mantiene la grasa mínima", () => {
    const r = dayMacros({ mode: "gkg", kcal: 2000, weightKg: 70, kind: "long", pct: DEFAULT_MACRO_PCT, gkg: DEFAULT_MACRO_GKG });
    expect(r.fatG).toBe(Math.round((2000 * 0.2) / 9));
    expect(r.proteinG * 4 + r.carbsG * 4 + r.fatG * 9).toBeLessThanOrEqual(2010);
    expect(r.warnings.length).toBe(1);
  });
  it("g/kg sin peso no inventa", () => {
    expect(dayMacros({ mode: "gkg", kcal: 2000, weightKg: null, kind: "easy", pct: DEFAULT_MACRO_PCT, gkg: DEFAULT_MACRO_GKG }).proteinG).toBe(0);
  });
  it("la semana da el % real de cada macro", () => {
    const w = weekSummary([
      { day: "a", kcal: 2500, proteinG: 125, carbsG: 313, fatG: 83 },
      { day: "b", kcal: 2500, proteinG: 125, carbsG: 313, fatG: 83 },
    ]);
    expect(w.kcal).toBe(5000);
    expect(w.pct.protein + w.pct.carbs + w.pct.fat).toBeGreaterThanOrEqual(99);
    expect(w.pct.carbs).toBe(50);
  });
});

describe("NE3 · sin doble conteo y desplazamientos", () => {
  const P2 = { weightKg: 70, age: 30, sex: "MALE" as const, bmrKcal: 1728 };
  it("kcal del reloj: resta la parte del factor de actividad de esos minutos", () => {
    // (1,45 − 1) × 1728 / 1440 × 60 min = 32,4 kcal
    const r = sessionNetKcal(sess({ kcal: 520, kcalFrom: "device", durationSec: 3600 }), { ...P2, neatFactor: 1.45 });
    expect(r.kcal).toBe(488);
  });
  it("sin factor (o 1) no cambia nada; sin duración avisa y conserva", () => {
    expect(sessionNetKcal(sess({ kcal: 520, kcalFrom: "device", durationSec: 3600 }), P2).kcal).toBe(520);
    const r = sessionNetKcal(sess({ kcal: 520, kcalFrom: "device", durationSec: null }), { ...P2, neatFactor: 1.45 });
    expect(r.kcal).toBe(520);
    expect(r.warning).toMatch(/Sin duración/);
  });
  // v3.10.3 · los tres caminos descuentan lo mismo: (factor − 1) × basal/1440 × min
  const PATHS = [
    { name: "reloj", source: "device", input: sess({ kcal: 520, kcalFrom: "device" }), active: 520 },
    { name: "Keytel", source: "hr", input: sess({ hrAvg: 150 }), active: keytelKcalPerMin(150, 70, 30, "MALE") * 60 - (1728 / 1440) * 60 },
    { name: "MET", source: "met", input: sess({ type: "STRENGTH", modality: null }), active: (5 - 1) * 70 },
  ] as const;
  for (const c of PATHS) {
    it(`${c.name}: con factor 1,45 resta la actividad diaria de esos minutos y con factor 1 (EA) no resta nada`, () => {
      const at = (neatFactor: number) => sessionNetKcal(c.input, { ...P2, neatFactor });
      expect(at(1.45)).toMatchObject({ source: c.source, kcal: Math.round(c.active - 0.45 * (1728 / 1440) * 60), warning: null });
      expect(at(1)).toMatchObject({ source: c.source, kcal: Math.round(c.active), warning: null });
      expect(sessionNetKcal(c.input, P2).kcal).toBe(at(1).kcal);
    });
  }
  it("una planificada (MET) también descuenta", () => {
    const planned = sess({ status: "PLANNED", type: "STRENGTH", modality: null });
    expect(sessionNetKcal(planned, { ...P2, neatFactor: 1.45 }).kcal).toBe(248);
  });
  it("sin basal no se descuenta y se dice", () => {
    const r = sessionNetKcal(sess({ type: "STRENGTH", modality: null }), { ...P2, bmrKcal: null, neatFactor: 1.45 });
    expect(r).toMatchObject({ kcal: 280, warning: expect.stringMatching(/Sin basal/) });
  });
  it("nunca negativo", () => {
    expect(sessionNetKcal(sess({ kcal: 10, kcalFrom: "manual", durationSec: 7200 }), { ...P2, neatFactor: 1.9 }).kcal).toBe(0);
  });
  it("neatFactorFor: fecha > día de la semana > factor general", () => {
    const m = { neatFactor: 1.45, commute: { bikeFactor: 1.6, carFactor: 1.3, byWeekday: { "1": "bike" as const }, byDate: { "2026-12-07": "car" as const, "2026-12-14": "base" as const } } };
    expect(neatFactorFor(m, "2026-12-07", 1)).toEqual({ factor: 1.3, mode: "car" });
    expect(neatFactorFor(m, "2026-12-14", 1)).toEqual({ factor: 1.45, mode: "base" });
    expect(neatFactorFor(m, "2026-12-21", 1)).toEqual({ factor: 1.6, mode: "bike" });
    expect(neatFactorFor(m, "2026-12-22", 2)).toEqual({ factor: 1.45, mode: "base" });
  });
});
