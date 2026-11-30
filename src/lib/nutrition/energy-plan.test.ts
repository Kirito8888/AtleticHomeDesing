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
    expect(r.warnings.join(" ")).toMatch(/proteína queda.*por debajo de tu mínimo/i);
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

describe("los tres en %", () => {
  const pct = (p: number, c: number, f: number) => plan({ protein: { unit: "pct", value: p }, carbs: { unit: "pct", value: c }, fat: { unit: "pct", value: f } });
  it("30/40/30 reparte las kcal tal cual, sin «resto»", () => {
    const r = ok(resolveDayPlan({ ...base, plan: pct(30, 40, 30) }));
    expect([r.proteinG, r.carbsG, r.fatG]).toEqual([225, 300, 100]);
    // 300 g de hidratos (4,3 g/kg) < tu mínimo de un día suave (5 g/kg): avisa, pero respeta lo escrito
    expect(r.warnings).toEqual(["Los hidratos quedan (300 g) por debajo de tu mínimo (350 g)."]);
    expect(Math.abs(sumKcal(r) - 3000)).toBeLessThanOrEqual(5);
  });
  it("da igual a quién vaya el resto: con tres % no interviene", () => {
    for (const flex of ["carbs", "fat", "proportional"] as const) {
      const r = ok(resolveDayPlan({ ...base, flex, plan: pct(25, 45, 30) }));
      expect([r.proteinG, r.carbsG, r.fatG]).toEqual([188, 338, 100]);
    }
  });
  it("si no suman 100 avisa de cuánto falta o sobra y deja lo escrito", () => {
    const low = ok(resolveDayPlan({ ...base, plan: pct(25, 40, 25) }));
    expect(low.warnings.join(" ")).toMatch(/suman 90 %: faltan 10 %/);
    expect(low.carbsG).toBe(300);
    const high = ok(resolveDayPlan({ ...base, plan: pct(30, 50, 30) }));
    expect(high.warnings.join(" ")).toMatch(/suman 110 %: sobran 10 %/);
  });
  it("sigue avisando si un % queda bajo tu mínimo", () => {
    const r = ok(resolveDayPlan({ ...base, plan: pct(10, 70, 20) }));
    expect(r.warnings.join(" ")).toMatch(/proteína.*por debajo de tu mínimo/i);
  });
});

describe("sin peso", () => {
  it("g, kcal y % funcionan; los mínimos y los g/kg piden el peso", () => {
    const r = ok(resolveDayPlan({ ...base, weightKg: null, plan: plan({ kcal: { mode: "fixed", value: 2000 }, protein: { unit: "pct", value: 30 }, carbs: { unit: "pct", value: 40 }, fat: { unit: "pct", value: 30 } }) }));
    expect([r.proteinG, r.carbsG, r.fatG]).toEqual([150, 200, 67]);
    expect(resolveDayPlan({ ...base, weightKg: null, plan: plan() }).ok).toBe(false);
    expect(resolveDayPlan({ ...base, weightKg: null, plan: plan({ protein: { unit: "gkg", value: 2 } }) }).ok).toBe(false);
    expect(ok(resolveDayPlan({ ...base, weightKg: null, flex: "carbs", plan: plan({ protein: { unit: "g", value: 140 }, fat: { unit: "g", value: 70 } }) })).proteinG).toBe(140);
  });
});

describe("«Ninguno»: los tres macros fijos", () => {
  const fixed = plan({ protein: { unit: "g", value: 150 }, carbs: { unit: "g", value: 300 }, fat: { unit: "g", value: 80 } });
  it("las kcal salen de la suma y avisa si se alejan del objetivo", () => {
    const r = ok(resolveDayPlan({ ...base, flex: "none", plan: fixed }));
    expect([r.proteinG, r.carbsG, r.fatG]).toEqual([150, 300, 80]);
    expect(r.kcal).toBe(150 * 4 + 300 * 4 + 80 * 9); // 2520
    expect(r.warnings.join(" ")).toMatch(/suman 2520 kcal; el objetivo del día era 3000 kcal/);
  });
  it("sin diferencia notable no avisa", () => {
    // 150·4 + 350·4 + 80·9 = 2720 ≈ 2700; 350 g = su mínimo de un día suave (5 g/kg × 70), 150 g > 112 g
    const r = ok(resolveDayPlan({ ...base, autoKcal: 2700, flex: "none", plan: plan({ protein: { unit: "g", value: 150 }, carbs: { unit: "g", value: 350 }, fat: { unit: "g", value: 80 } }) }));
    expect(r.warnings).toEqual([]);
  });
  it("el flex propio del día manda sobre el general", () => {
    const own = ok(resolveDayPlan({ ...base, flex: "carbs", plan: { ...fixed, flex: "none" } }));
    expect(own.carbsG).toBe(300);
    const general = ok(resolveDayPlan({ ...base, flex: "carbs", plan: fixed }));
    expect(general.carbsG).not.toBe(300); // con el resto a hidratos, los 300 g de la hoja se ignoran
  });
  it("con «ninguno» los mínimos y g/kg siguen necesitando el peso", () => {
    expect(resolveDayPlan({ ...base, weightKg: null, flex: "none", plan: plan() }).ok).toBe(false);
  });
});
