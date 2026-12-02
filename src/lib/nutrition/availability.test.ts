import { describe, expect, it } from "vitest";

import { availabilityWeek, eaStatus, eaTarget } from "./availability";

const P = { targetMale: 40, targetFemale: 45, low: 30 };
const ffm = { kg: 50, source: "isak" as const, approximate: false, date: "2026-11-20" };
const week = (intake: Array<number | null>, ex = 500) => intake.map((k, i) => ({ date: `2026-11-${String(20 + i).padStart(2, "0")}`, intakeKcal: k, exerciseKcal: ex }));

describe("disponibilidad energética (NE3)", () => {
  it("umbral por sexo: hombre 40; mujer, otro y sin sexo 45", () => {
    expect(eaTarget("MALE", P)).toBe(40);
    expect(eaTarget("FEMALE", P)).toBe(45);
    expect(eaTarget("OTHER", P)).toBe(45);
    expect(eaTarget(null, P)).toBe(45);
  });
  it("estado: < 30 baja, entre 30 y el objetivo reducida, ≥ objetivo en el objetivo", () => {
    expect(eaStatus(29.9, 45, 30)).toBe("low");
    expect(eaStatus(30, 45, 30)).toBe("reduced");
    expect(eaStatus(45, 45, 30)).toBe("optimal");
  });
  it("(comido − ejercicio) ÷ MLG por día y media de los días con registro", () => {
    const r = availabilityWeek(week([2500, 2500, 2500, 2500, null, 150, 3000]), ffm, { target: 45, low: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.days[0].ea).toBe(40); // (2500 − 500) / 50
    expect(r.days[4].ea).toBeNull();
    expect(r.days[5].ea).toBeNull(); // ≤ 300 kcal no es un día registrado
    expect(r.days[6].ea).toBe(50);
    expect(r.mean).toBe(42); // (40×4 + 50) / 5
    expect(r.status).toBe("reduced");
    expect(r.missingDays).toEqual(["2026-11-24", "2026-11-25"]);
  });
  it("media baja → low", () => {
    const r = availabilityWeek(week([1500, 1500, 1500, 1500, 1500, 1500, 1500]), ffm, { target: 45, low: 30 });
    expect(r.ok && r.status).toBe("low"); // (1500 − 500) / 50 = 20
  });
  it("menos de 4 días: lo dice y no da número", () => {
    const r = availabilityWeek(week([2500, 2500, 2500, null, null, null, null]), ffm, { target: 45, low: 30 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/al menos 4/);
  });
  it("sin masa libre de grasa: motivo, nunca número", () => {
    const r = availabilityWeek(week([2500, 2500, 2500, 2500, 2500, 2500, 2500]), null, { target: 45, low: 30 });
    expect(r.ok).toBe(false);
    expect(r.days.every((d) => d.ea === null)).toBe(true);
  });
  it("báscula: se marca aproximada", () => {
    const r = availabilityWeek(week([2500, 2500, 2500, 2500, 2500, 2500, 2500]), { ...ffm, source: "bia", approximate: true }, { target: 45, low: 30 });
    expect(r.ok && r.approximate).toBe(true);
  });
});
