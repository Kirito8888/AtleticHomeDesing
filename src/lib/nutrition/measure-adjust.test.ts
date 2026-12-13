import { describe, expect, it } from "vitest";

import { MAX_DEFICIT, MAX_SURPLUS, MAX_WEEKLY_CHANGE } from "./expenditure";
import { type AdjustInput, measureAdjustDraft, measureShift } from "./measure-adjust";

const TODAY = "2026-12-13";
const base = (o: Partial<AdjustInput> = {}): AdjustInput => ({
  params: { metric: "waist", when: "up", change: 1, weeks: 4, kcal: -150 },
  today: TODAY,
  points: { waist: [{ date: "2026-11-08", value: 80 }, { date: "2026-12-06", value: 82 }], skinfolds: [], weight: [] },
  age: 30,
  maintenanceKcal: 2500,
  trendWeightKg: 70,
  current: { kcal: 2400, proteinG: 120, carbsG: 250, fatG: 70 },
  modelEnabled: false,
  paused: false,
  lastAcceptedAt: null,
  weightKg: 70,
  heightCm: 175,
  weightGoal: null,
  ...o,
});
const draftOf = (i: AdjustInput) => {
  const d = measureAdjustDraft(i);
  if (d.status !== "draft") throw new Error(`sin borrador: ${d.code} ${d.reason}`);
  return d;
};

describe("measureShift", () => {
  it("compara la última toma con la más reciente de hace ≥ N semanas; sin dato = null", () => {
    expect(measureShift(base().points.waist, 4, TODAY)?.diff).toBe(2);
    expect(measureShift(base().points.waist, 8, TODAY)).toBeNull();
    expect(measureShift([], 4, TODAY)).toBeNull();
    expect(measureShift([{ date: "2026-09-01", value: 80 }, { date: "2026-10-01", value: 82 }], 4, TODAY)).toBeNull(); // demasiado vieja
  });
});

describe("measureAdjustDraft", () => {
  it("con medidas que lo justifican propone un borrador dentro de los topes", () => {
    const d = draftOf(base());
    expect(d.goal.kcal).toBe(2250);
    expect(d.deltaKcal).toBe(-150);
    expect(d.goal.proteinG).toBe(120); // se conservan proteína y grasa
    expect(d.goal.fatG).toBe(70);
    expect(d.goal.carbsG).toBe(Math.round((2250 - 480 - 630) / 4));
  });
  it("no dispara si la medida no cambió lo que pide la regla", () => {
    const d = measureAdjustDraft(base({ params: { ...base().params, change: 5 } }));
    expect(d).toMatchObject({ status: "none", code: "not_triggered" });
  });
  it("nunca cambia más de MAX_WEEKLY_CHANGE por vez aunque la regla pida más", () => {
    const d = draftOf(base({ params: { ...base().params, kcal: -150 }, current: { kcal: 2500, proteinG: 120, carbsG: 300, fatG: 70 } }));
    expect(Math.abs(d.deltaKcal)).toBeLessThanOrEqual(MAX_WEEKLY_CHANGE);
  });
  it("el déficit nunca pasa de MAX_DEFICIT sobre el gasto y el superávit de MAX_SURPLUS", () => {
    const low = measureAdjustDraft(base({ current: { kcal: 2210, proteinG: 120, carbsG: 250, fatG: 70 } }));
    expect(low.status === "draft" ? low.goal.kcal : 2200).toBeGreaterThanOrEqual(2500 - MAX_DEFICIT);
    const atLimit = measureAdjustDraft(base({ current: { kcal: 2200, proteinG: 120, carbsG: 250, fatG: 70 } }));
    expect(atLimit).toMatchObject({ status: "none", code: "no_room" });
    const up = measureAdjustDraft(base({ params: { ...base().params, kcal: 150 }, current: { kcal: 2740, proteinG: 120, carbsG: 250, fatG: 70 } }));
    expect(up.status === "draft" ? up.goal.kcal : 2750).toBeLessThanOrEqual(2500 + MAX_SURPLUS);
  });
  it("recorta a los topes y lo dice (capped)", () => {
    const d = draftOf(base({ current: { kcal: 2300, proteinG: 120, carbsG: 250, fatG: 70 } }));
    expect(d.goal.kcal).toBe(2200);
    expect(d.capped).toBe(true);
  });
  it("menores y sin fecha de nacimiento: solo mantener", () => {
    expect(measureAdjustDraft(base({ age: 16 }))).toMatchObject({ status: "none", code: "maintain_only" });
    expect(measureAdjustDraft(base({ age: 17.9 }))).toMatchObject({ code: "maintain_only" });
    expect(measureAdjustDraft(base({ age: null }))).toMatchObject({ code: "maintain_only" });
    expect(measureAdjustDraft(base({ age: 18 })).status).toBe("draft");
  });
  it("sin gasto estimado (calibrando) no hay borrador", () => {
    expect(measureAdjustDraft(base({ maintenanceKcal: null }))).toMatchObject({ code: "calibrating" });
  });
  it("sin medida suficiente se nombra cuál falta (nunca 0)", () => {
    const d = measureAdjustDraft(base({ params: { ...base().params, metric: "skinfolds" } }));
    expect(d).toMatchObject({ code: "no_data" });
    expect(d.status === "none" && d.reason).toMatch(/pliegues/);
  });
  it("con el modelo de energía y sin objetivo manual no se ofrece; con objetivo manual sí", () => {
    expect(measureAdjustDraft(base({ modelEnabled: true, current: null }))).toMatchObject({ code: "model_active" });
    expect(measureAdjustDraft(base({ modelEnabled: true })).status).toBe("draft");
  });
  it("embarazo/posparto: pausado", () => {
    expect(measureAdjustDraft(base({ paused: true }))).toMatchObject({ code: "paused" });
  });
  it("un ajuste cada 7 días", () => {
    expect(measureAdjustDraft(base({ lastAcceptedAt: "2026-12-10" }))).toMatchObject({ code: "recent" });
    expect(measureAdjustDraft(base({ lastAcceptedAt: "2026-12-06" })).status).toBe("draft");
  });
  it("barreras de weight-goal: IMC actual < 18,5, falta de altura/peso y ritmo", () => {
    expect(measureAdjustDraft(base({ weightKg: 50, heightCm: 175 }))).toMatchObject({ code: "barrier" }); // IMC 16,3
    const noH = measureAdjustDraft(base({ heightCm: null }));
    expect(noH).toMatchObject({ code: "barrier" });
    expect(noH.status === "none" && noH.reason).toMatch(/altura/);
    expect(measureAdjustDraft(base({ weightKg: null }))).toMatchObject({ code: "barrier" });
  });
  it("con peso objetivo de subir no se propone déficit; con bajar, no superávit", () => {
    const gain = measureAdjustDraft(base({ weightGoal: { targetKg: 75, weeklyRateKg: 0.25 } }));
    expect(gain.status === "draft" ? gain.goal.kcal : 2500).toBeGreaterThanOrEqual(2500);
    const lose = measureAdjustDraft(base({ params: { ...base().params, kcal: 150 }, current: { kcal: 2450, proteinG: 120, carbsG: 250, fatG: 70 }, weightGoal: { targetKg: 65, weeklyRateKg: 0.25 } }));
    expect(lose.status === "draft" ? lose.goal.kcal : 2500).toBeLessThanOrEqual(2500);
  });
  it("un peso objetivo que no pasa las barreras (IMC < 18,5) bloquea con su mensaje", () => {
    expect(measureAdjustDraft(base({ weightGoal: { targetKg: 50, weeklyRateKg: 0.25 } }))).toMatchObject({ code: "barrier" });
  });
});
