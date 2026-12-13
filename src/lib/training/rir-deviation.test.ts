import { describe, expect, it } from "vitest";

import { rirDeviationSuggestion, type RirHistoryItem, type RirRule } from "./rir-deviation";

// Datos sintéticos.
const h = (date: string, planRir: number | null, doneRir: number | null, kg = 80, reps = 5): RirHistoryItem => ({ date, planRir, doneRir, kg, reps });
const NEXT = { kg: 80, reps: 5, rir: 2 };
const OPTS = { maxPct: 10, step: 2.5 };
const RULE: RirRule = { rir: 1, sessions: 2, direction: "harder" };

describe("rir-deviation", () => {
  it("dos sesiones a RIR más bajo del pedido → propone menos kg con el motivo", () => {
    const s = rirDeviationSuggestion("Sentadilla", [h("2026-12-10", 2, 0), h("2026-12-08", 2, 0.5)], NEXT, RULE, OPTS)!;
    expect(s.direction).toBe("harder");
    expect(s.kg).toBeLessThan(80);
    expect(s.planKg).toBe(80);
    expect(s.why).toMatch(/2 últimas sesiones de Sentadilla/);
    expect(s.why).toMatch(/RIR medio 0,3 con 2 pedido/);
    expect(s.why).toMatch(/Ni la RM ni el plan cambian/);
  });
  it("una sola sesión no basta si la regla pide dos; una sin desviación rompe la racha", () => {
    expect(rirDeviationSuggestion("S", [h("a", 2, 0)], NEXT, RULE, OPTS)).toBeNull();
    expect(rirDeviationSuggestion("S", [h("b", 2, 0), h("a", 2, 2)], NEXT, RULE, OPTS)).toBeNull();
    expect(rirDeviationSuggestion("S", [h("b", 2, null), h("a", 2, 0)], NEXT, RULE, OPTS)).toBeNull();
    expect(rirDeviationSuggestion("S", [h("b", 2, 1.5), h("a", 2, 0)], NEXT, RULE, OPTS)).toBeNull(); // 0,5 < 1
  });
  it("sentido: harder no salta por RIR más alto; easier propone más kg; both vale para cualquiera", () => {
    const easy = [h("b", 2, 4), h("a", 2, 3.5)];
    expect(rirDeviationSuggestion("S", easy, NEXT, RULE, OPTS)).toBeNull();
    const up = rirDeviationSuggestion("S", easy, NEXT, { ...RULE, direction: "easier" }, OPTS)!;
    expect(up.kg).toBeGreaterThan(80);
    expect(rirDeviationSuggestion("S", easy, NEXT, { ...RULE, direction: "both" }, OPTS)!.direction).toBe("easier");
    expect(rirDeviationSuggestion("S", [h("b", 2, 0), h("a", 2, 4)], NEXT, { ...RULE, direction: "both" }, OPTS)).toBeNull(); // sentidos mezclados
  });
  it("tope ±maxPct y paso de discos; nunca igual al plan", () => {
    // e1RM 90 → 7 reps = 75 kg; con tope ±5 % (76–84) se limita al primer escalón dentro del tope
    const s = rirDeviationSuggestion("S", [h("b", 2, 0, 80, 5), h("a", 2, 0, 80, 5)], NEXT, RULE, { maxPct: 5, step: 2.5 })!;
    expect(s.capped).toBe(true);
    expect(s.kg).toBe(77.5);
    expect(s.kg).toBeGreaterThanOrEqual(76);
    // Con un cálculo que no se mueve, un paso de disco en el sentido de la regla
    const flat = rirDeviationSuggestion("S", [h("b", 2, 1, 80, 5), h("a", 2, 1, 80, 5)], { kg: 80, reps: 5, rir: 1 }, RULE, { maxPct: 10, step: 2.5 })!;
    expect(flat.kg).toBeLessThan(80);
  });
  it("modo down: redondea hacia abajo", () => {
    const a = rirDeviationSuggestion("S", [h("b", 2, 0), h("a", 2, 0)], NEXT, RULE, { ...OPTS, round: "down" })!;
    const b = rirDeviationSuggestion("S", [h("b", 2, 0), h("a", 2, 0)], NEXT, RULE, { ...OPTS, round: "nearest" })!;
    expect(a.kg).toBeLessThanOrEqual(b.kg);
  });
  it("sin kg planificados no propone", () => {
    expect(rirDeviationSuggestion("S", [h("b", 2, 0), h("a", 2, 0)], { kg: 0, reps: 5, rir: 2 }, RULE, OPTS)).toBeNull();
  });
});
