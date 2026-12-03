import { describe, expect, it } from "vitest";

import { fastingEligibility, fastProblem, fastStatus, overlaps, plannedWindow } from "./fasting";

const d = (s: string) => new Date(s);

describe("ayuno (NC7)", () => {
  it("mayoría de edad por calendario: el día del cumpleaños ya es adulta; sin fecha, no se ofrece", () => {
    expect(fastingEligibility("2008-12-03", "2026-12-03")).toBe("ADULT");
    expect(fastingEligibility("2008-12-04", "2026-12-03")).toBe("MINOR");
    expect(fastingEligibility("2010-01-01", "2026-12-03")).toBe("MINOR");
    expect(fastingEligibility(null, "2026-12-03")).toBe("UNKNOWN");
  });
  it("validación: ni inicio ni fin en el futuro, fin tras inicio, máximo 7 días", () => {
    const now = d("2026-12-03T10:00:00Z");
    expect(fastProblem(d("2026-12-03T09:00:00Z"), null, now)).toBeNull();
    expect(fastProblem(d("2026-12-03T12:00:00Z"), null, now)).toMatch(/futuro/);
    expect(fastProblem(d("2026-12-02T20:00:00Z"), d("2026-12-02T10:00:00Z"), now)).toMatch(/anterior/);
    expect(fastProblem(d("2026-12-02T20:00:00Z"), d("2026-12-03T11:00:00Z"), now)).toMatch(/futuro/);
    expect(fastProblem(d("2026-11-20T20:00:00Z"), d("2026-12-03T09:00:00Z"), now)).toMatch(/7 días/);
  });
  it("solape: un ayuno abierto llega hasta ahora", () => {
    const now = d("2026-12-03T10:00:00Z");
    const a = { startAt: d("2026-12-02T20:00:00Z"), endAt: null, targetMinutes: 960 };
    expect(overlaps(a, { startAt: d("2026-12-01T10:00:00Z"), endAt: d("2026-12-02T21:00:00Z"), targetMinutes: 600 }, now)).toBe(true);
    expect(overlaps(a, { startAt: d("2026-12-01T10:00:00Z"), endAt: d("2026-12-02T19:00:00Z"), targetMinutes: 600 }, now)).toBe(false);
  });
  it("estado activo: transcurrido, fin previsto y objetivo cumplido", () => {
    const f = { startAt: d("2026-12-02T20:00:00Z"), endAt: null, targetMinutes: 960 };
    const s = fastStatus(d("2026-12-03T10:30:00Z"), f, null);
    expect(s).toMatchObject({ state: "ACTIVE", elapsedMin: 870, reached: false });
    expect(fastStatus(d("2026-12-03T12:30:00Z"), f, null)).toMatchObject({ reached: true });
  });
  it("horario: la ventana de ayer que cruza la medianoche sigue vigente hoy (horas de Madrid)", () => {
    // miércoles 2-dic 21:00 Madrid (invierno, UTC+1) = 20:00Z; 16 h → jueves 13:00 Madrid
    const sch = { weekdays: [3], startTime: "21:00", targetMinutes: 960, active: true };
    const w = plannedWindow(sch, d("2026-12-03T08:00:00Z"));
    expect(w?.startAt.toISOString()).toBe("2026-12-02T20:00:00.000Z");
    expect(plannedWindow(sch, d("2026-12-03T13:00:00Z"))).toBeNull(); // 14:00 Madrid: ya acabó
    expect(plannedWindow({ ...sch, active: false }, d("2026-12-03T08:00:00Z"))).toBeNull();
  });
  it("horario en verano: 21:00 de Madrid = 19:00Z; el programado no arranca solo y no se repite si ya empezó", () => {
    const sch = { weekdays: [3], startTime: "21:00", targetMinutes: 600, active: true };
    const now = d("2026-07-01T18:00:00Z"); // 20:00 Madrid, antes de empezar
    expect(plannedWindow(sch, now)?.startAt.toISOString()).toBe("2026-07-01T19:00:00.000Z");
    expect(fastStatus(now, null, sch)).toMatchObject({ state: "PLANNED", started: false });
    expect(fastStatus(d("2026-07-01T20:00:00Z"), null, sch, d("2026-07-01T19:05:00Z"))).toEqual({ state: "NONE" });
  });
});
