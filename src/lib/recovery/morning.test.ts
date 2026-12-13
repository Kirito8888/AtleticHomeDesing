// v3.8 AT5 · Control de la mañana: reglas puras (datos sintéticos).
import { describe, expect, it } from "vitest";

import { daysLabel, dueOn, hrvMean, isoWeekday, morningInputSchema, shouldApply, symptomInputSchema, zoneInputSchema } from "./morning";

describe("control de la mañana (puro)", () => {
  it("día ISO: 1 = lunes … 7 = domingo", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
  });

  it("sin días marcados no se pregunta nunca (no hay valor por defecto)", () => {
    expect(dueOn({ days: [] }, "2026-12-14")).toBe(false);
    expect(dueOn({ days: null }, "2026-12-14")).toBe(false);
    expect(dueOn({ days: [1] }, "2026-12-14")).toBe(true);
    expect(dueOn({ days: [1] }, "2026-12-15")).toBe(false);
    expect(dueOn({ days: [1, 2, 3, 4, 5, 6, 7], archived: true }, "2026-12-14")).toBe(false);
    expect(zoneInputSchema.safeParse({ name: "Zona A", side: "left", days: [] }).success).toBe(false);
    expect(symptomInputSchema.safeParse({ name: "Síntoma A" }).success).toBe(false);
    expect(zoneInputSchema.parse({ name: " Zona A ", side: "none", days: [3, 1, 1] })).toEqual({ name: "Zona A", side: "none", days: [1, 3] });
  });

  it("VFC por series: media a una décima; sin lecturas = null, nunca 0", () => {
    expect(hrvMean([60, 64, 65])).toBe(63);
    expect(hrvMean([60.4, 61])).toBe(60.7);
    expect(hrvMean([])).toBeNull();
    expect(morningInputSchema.safeParse({ date: "2026-12-14", hrv: [0] }).success).toBe(false);
    expect(morningInputSchema.safeParse({ date: "2026-12-14", hrv: [301] }).success).toBe(false);
  });

  it("dolor 0-10 entero por zona y síntomas sí/no", () => {
    expect(morningInputSchema.safeParse({ date: "2026-12-14", zones: { z1: 11 } }).success).toBe(false);
    expect(morningInputSchema.safeParse({ date: "2026-12-14", zones: { z1: 2.5 } }).success).toBe(false);
    expect(morningInputSchema.safeParse({ date: "2026-12-14", symptoms: { s1: 1 } }).success).toBe(false);
    expect(morningInputSchema.parse({ date: "2026-12-14", zones: { z1: 0 } })).toMatchObject({ zones: { z1: 0 }, symptoms: {}, hrv: [], note: "" });
  });

  it("bandeja sin red: la misma clave no se aplica dos veces y lo antiguo no pisa lo nuevo", () => {
    expect(shouldApply(null, { clientKey: "k1-aaaaaaaa", savedAt: 1 })).toBe(true);
    expect(shouldApply({ clientKey: "k1-aaaaaaaa", savedAt: 10 }, { clientKey: "k1-aaaaaaaa", savedAt: 10 })).toBe(false);
    expect(shouldApply({ clientKey: "k2-aaaaaaaa", savedAt: 10 }, { clientKey: "k1-aaaaaaaa", savedAt: 5 })).toBe(false);
    expect(shouldApply({ clientKey: "k1-aaaaaaaa", savedAt: 10 }, { clientKey: "k2-aaaaaaaa", savedAt: 11 })).toBe(true);
  });

  it("texto de los días", () => {
    expect(daysLabel([1])).toBe("solo lunes");
    expect(daysLabel([1, 3, 5])).toBe("L, X, V");
    expect(daysLabel([1, 2, 3, 4, 5, 6, 7])).toBe("todos los días");
  });
});
