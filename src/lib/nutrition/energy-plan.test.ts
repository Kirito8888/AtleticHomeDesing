import { describe, expect, it } from "vitest";

import { DEFAULT_DAY_PLAN, DEFAULT_FLOORS, type DayPlan, type Flex, isDayPlan, planFor, resolveDayPlan } from "./energy-plan";

const base = { autoKcal: 3000 as number | null, weightKg: 70 as number | null, kind: "easy" as const, floors: DEFAULT_FLOORS, flex: "carbs" as Flex };
const plan = (o: Partial<DayPlan> = {}): DayPlan => ({ ...DEFAULT_DAY_PLAN, ...o });
const ok = (r: ReturnType<typeof resolveDayPlan>) => {
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const sumKcal = (r: { proteinG: number; carbsG: number; fatG: number }) => r.proteinG * 4 + r.carbsG * 4 + r.fatG * 9;

describe("plan por defecto: mínimos con tus datos y el resto a hidratos", () => {
  it("proteína 1,6 g/kg y grasa 0,8 g/kg; los hidratos absorben lo demás", () => {
    const r = ok(resolveDayPlan({ ...base, plan: plan() }));
    expect(r.proteinG).toBe(112); // 1,6 × 70
    expect(r.fatG).toBe(Math.max(56, Math.ceil((3000 * 0.2) / 9))); // 0,8 × 70 = 56 < 20 % de 3000 = 67
    expect(Math.abs(sumKcal(r) - 3000)).toBeLessThanOrEqual(5);
    expect(r.warnings).toEqual([]);
  });
  it("más gasto → más hidratos, proteína y grasa estables", () => {
    const a = ok(resolveDayPlan({ ...base, plan: plan(), autoKcal: 2600 }));
    const b = ok(resolveDayPlan({ ...base, plan: plan(), autoKcal: 3400 }));
    expect(b.carbsG).toBeGreaterThan(a.carbsG);
    expect(b.proteinG).toBe(a.proteinG);
  });
});

describe("unidades", () => {
  it("g, g/kg, kcal y % se convierten a gramos", () => {
    const g = ok(resolveDayPlan({ ...base, flex: "carbs", plan: plan({ protein: { unit: "g", value: 130 }, fat: { unit: "g", value: 80 } }) }));
    expect([g.proteinG, g.fatG]).toEqual([130, 80]);
    const gkg = ok(resolveDayPlan({ ...base, flex: "carbs", plan: plan({ protein: { unit: "gkg", value: 2 }, fat: { unit: "gkg", value: 1 } }) }));
    expect([gkg.proteinG, gkg.fatG]).toEqual([140, 70]);
    const kc = ok(resolveDayPlan({ ...base, flex: "carbs", plan: plan({ protein: { unit: "kcal", value: 600 }, fat: { unit: "kcal", value: 900 } }) }));
    expect([kc.proteinG, kc.fatG]).toEqual([150, 100]);
    const pc = ok(resolveDayPlan({ ...base, flex: "carbs", plan: plan({ protein: { unit: "pct", value: 20 }, fat: { unit: "pct", value: 30 } }) }));
    expect([pc.proteinG, pc.fatG]).toEqual([150, 100]);
    for (const r of [g, gkg, kc, pc]) expect(Math.abs(sumKcal(r) - 3000)).toBeLessThanOrEqual(5);
  });
  it("kcal fijas mandan sobre las automáticas", () => {
    const r = ok(resolveDayPlan({ ...base, plan: plan({ kcal: { mode: "fixed", value: 2400 } }) }));
    expect(r.kcal).toBe(2400);
    expect(Math.abs(sumKcal(r) - 2400)).toBeLessThanOrEqual(5);
  });
});

describe("a quién va el resto", () => {
  const p = plan({ protein: { unit: "gkg", value: 2 }, carbs: { unit: "g", value: 300 }, fat: { unit: "g", value: 70 } });
  it("a la grasa: hidratos fijos", () => {
    const r = ok(resolveDayPlan({ ...base, flex: "fat", plan: p }));
    expect(r.carbsG).toBe(300);
    expect(r.proteinG).toBe(140);
    expect(Math.abs(sumKcal(r) - 3000)).toBeLessThanOrEqual(5);
  });
  it("proporcional: la proteína fija y hidratos/grasa mantienen su proporción", () => {
    const r = ok(resolveDayPlan({ ...base, flex: "proportional", plan: p }));
    expect(r.proteinG).toBe(140);
    expect(Math.abs(sumKcal(r) - 3000)).toBeLessThanOrEqual(8);
    const ratio = (r.carbsG * 4) / (r.fatG * 9);
    expect(ratio).toBeGreaterThan((300 * 4) / (70 * 9) - 0.1);
    expect(ratio).toBeLessThan((300 * 4) / (70 * 9) + 0.1);
  });
});

describe("avisos", () => {
  it("bajo el mínimo: avisa y deja el valor", () => {
    const r = ok(resolveDayPlan({ ...base, plan: plan({ protein: { unit: "gkg", value: 1 } }) }));
    expect(r.proteinG).toBe(70);
    expect(r.warnings.join(" ")).toMatch(/proteína.*por debajo de tu mínimo/i);
  });
  it("kcal que no cubren los mínimos: suben y lo dice", () => {
    const r = ok(resolveDayPlan({ ...base, autoKcal: 1500, plan: plan() }));
    expect(r.raisedKcal).toBe(true);
    expect(r.kcal).toBeGreaterThan(1500);
    expect(r.warnings[0]).toMatch(/sube a/);
  });
  it("macros que suman más que las kcal: el objetivo sube y el resto queda en 0", () => {
    const r = ok(resolveDayPlan({ ...base, autoKcal: 2500, plan: plan({ protein: { unit: "g", value: 200 }, fat: { unit: "g", value: 200 } }) }));
    expect(r.carbsG).toBe(0);
    expect(r.kcal).toBe(200 * 4 + 200 * 9);
    expect(r.warnings.join(" ")).toMatch(/más que el objetivo/);
  });
  it("el tipo de día cambia el mínimo de hidratos", () => {
    const rest = ok(resolveDayPlan({ ...base, kind: "rest", flex: "fat", plan: plan() }));
    const long = ok(resolveDayPlan({ ...base, kind: "long", flex: "fat", plan: plan() }));
    expect(long.carbsG).toBeGreaterThan(rest.carbsG);
    expect(long.carbsG).toBe(490); // 7 g/kg × 70
  });
  it("sin kcal o sin peso no inventa", () => {
    expect(resolveDayPlan({ ...base, autoKcal: null, plan: plan() }).ok).toBe(false);
    expect(resolveDayPlan({ ...base, weightKg: null, plan: plan() }).ok).toBe(false);
  });
});

describe("qué plan manda", () => {
  const prefs = (macroMode: string, o: Record<string, unknown> = {}) => ({ macroMode, macroPlan: { byWeekday: { "2": plan({ protein: { unit: "g", value: 150 } }) } }, nutritionDayTargets: o });
  it("un día concreto prevalece sobre el día de la semana", () => {
    const day = plan({ protein: { unit: "g", value: 99 } });
    expect(planFor(prefs("plan", { "2026-12-01": day }), "2026-12-01", 2)).toBe(day);
    expect(planFor(prefs("plan"), "2026-12-01", 2)?.protein.value).toBe(150);
  });
  it("fuera del modo plan solo cuenta el día concreto", () => {
    expect(planFor(prefs("rules"), "2026-12-01", 2)).toBeNull();
  });
  it("el formato antiguo (gramos) no es un plan", () => {
    expect(isDayPlan({ kcal: 2000, proteinG: 100, carbsG: 250, fatG: 70 })).toBe(false);
    expect(isDayPlan(DEFAULT_DAY_PLAN)).toBe(true);
  });
});
