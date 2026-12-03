import { describe, expect, it } from "vitest";

import { checkWeightGoal } from "./weight-goal";

const base = { currentKg: 70, heightCm: 170, age: 30, targetKg: 65, weeklyRateKg: 0.5 };

describe("barreras del peso objetivo (NC8)", () => {
  it("un objetivo razonable pasa y calcula semanas con el tope de kcal", () => {
    const r = checkWeightGoal(base);
    expect(r.ok && r.direction).toBe("lose");
    // 300 kcal/día × 7 / 7700 = 0,27 kg/semana: el tope manda sobre 0,5
    expect(r.ok && r.cappedByKcal).toBe(true);
    expect(r.ok && r.weeks).toBe(Math.ceil(5 / ((300 * 7) / 7700)));
  });
  it("IMC objetivo < 18,5 bloquea al bajar (18,49 sí bloquea, 18,5 pasa)", () => {
    const h = 170;
    const kg = (b: number) => b * (h / 100) ** 2;
    expect(checkWeightGoal({ ...base, currentKg: 60, targetKg: kg(18.49) - 0.02 }).ok).toBe(false);
    const r = checkWeightGoal({ ...base, currentKg: 60, targetKg: 53.4, weeklyRateKg: 0.2 });
    expect(!r.ok && r.code).toBe("bmi_too_low");
    expect(checkWeightGoal({ ...base, currentKg: 60, targetKg: 54, weeklyRateKg: 0.2 }).ok).toBe(true);
  });
  it("subir de peso hacia el rango sano se permite aunque el objetivo siga bajo 18,5", () => {
    expect(checkWeightGoal({ ...base, currentKg: 50, targetKg: 52, weeklyRateKg: 0.3 }).ok).toBe(true);
  });
  it("ritmo: 1 % pasa, más bloquea", () => {
    expect(checkWeightGoal({ ...base, weeklyRateKg: 0.7 }).ok).toBe(true);
    const r = checkWeightGoal({ ...base, weeklyRateKg: 0.71 });
    expect(!r.ok && r.code).toBe("rate_too_fast");
  });
  it("menores y sin fecha de nacimiento: solo mantener", () => {
    const m = checkWeightGoal({ ...base, age: 16 });
    expect(!m.ok && m.code).toBe("minor_maintain_only");
    const n = checkWeightGoal({ ...base, age: null });
    expect(!n.ok && n.code).toBe("missing_birthdate");
    expect(checkWeightGoal({ ...base, age: 16, targetKg: 70, weeklyRateKg: 0 }).ok).toBe(true);
  });
  it("sin altura o sin peso dice qué falta", () => {
    expect(checkWeightGoal({ ...base, heightCm: null })).toMatchObject({ ok: false, code: "missing_height" });
    expect(checkWeightGoal({ ...base, currentKg: null })).toMatchObject({ ok: false, code: "missing_weight" });
  });
});
