import { describe, expect, it } from "vitest";

import { averageImplied, compareAppleEnergy } from "./apple-energy";

describe("energía de Apple Salud (contraste)", () => {
  it("resta las kcal de las sesiones con kcal (ya van en la activa) y saca el factor implícito", () => {
    const r = compareAppleEnergy({ day: "2026-11-20", activeKcal: 900, basalKcal: 1700, sessionKcal: 500, sessionsWithoutKcal: 0 }, 1.4);
    expect(r.total).toBe(2600);
    expect(r.outsideSessions).toBe(2100);
    expect(r.impliedFactor).toBe(1.24);
    expect(r.modelFactor).toBe(1.4);
    expect(r.note).toBeNull();
  });
  it("sesiones sin kcal no se restan y se avisa", () => {
    const r = compareAppleEnergy({ day: "d", activeKcal: 600, basalKcal: 1500, sessionKcal: 0, sessionsWithoutKcal: 1 }, 1.3);
    expect(r.note).toMatch(/sin kcal/);
  });
  it("sin activa o sin basal: sin factor (null, nunca 0)", () => {
    const r = compareAppleEnergy({ day: "d", activeKcal: 600, basalKcal: null, sessionKcal: 0, sessionsWithoutKcal: 0 }, 1.3);
    expect(r.impliedFactor).toBeNull();
    expect(r.outsideSessions).toBeNull();
    expect(compareAppleEnergy({ day: "d", activeKcal: null, basalKcal: null, sessionKcal: 0, sessionsWithoutKcal: 0 }, 1.3).total).toBeNull();
  });
  it("la media solo cuenta los días con dato", () => {
    const a = compareAppleEnergy({ day: "a", activeKcal: 800, basalKcal: 1600, sessionKcal: 0, sessionsWithoutKcal: 0 }, 1.4);
    const b = compareAppleEnergy({ day: "b", activeKcal: null, basalKcal: null, sessionKcal: 0, sessionsWithoutKcal: 0 }, 1.4);
    expect(averageImplied([a, b])).toEqual({ factor: 1.5, days: 1 });
    expect(averageImplied([b]).factor).toBeNull();
  });
});
