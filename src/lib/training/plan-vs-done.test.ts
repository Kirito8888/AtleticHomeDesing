import { describe, expect, it } from "vitest";

import { planVsDone } from "./plan-vs-done";

const set = (reps: number, weightKg: number, isWarmup = false) => ({ reps, weightKg, rpe: null, isWarmup });

describe("planificado frente a hecho", () => {
  it("series efectivas, kg medio, tonelaje y lo que no estaba en el plan", () => {
    const r = planVsDone(
      [
        { exercise: "Sentadilla", exerciseId: "sq", sets: [set(6, 40, true), set(4, 80), set(4, 80), set(4, 80)] },
        { exercise: "Ejercicio raro", exerciseId: null, sets: [set(5, 0)] },
      ],
      [
        { exerciseId: "sq", exercise: "Sentadilla", reps: 4, weightKg: 80, isWarmup: false },
        { exerciseId: "sq", exercise: "Sentadilla", reps: 4, weightKg: 82.5, isWarmup: false },
        { exerciseId: "pull", exercise: "Dominadas", reps: 8, weightKg: 0, isWarmup: false },
      ],
    );
    expect(r[0]).toEqual({ suggestedKg: null, exercise: "Sentadilla", exerciseId: "sq", plan: { sets: 3, reps: 12, avgKg: 80, tonnage: 960, rir: null }, done: { sets: 2, reps: 8, avgKg: 81.3, tonnage: 650, rir: null }, rirDelta: null, tonnagePct: -32 });
    expect(r[1]).toMatchObject({ exercise: "Ejercicio raro", done: null });
    expect(r[2]).toMatchObject({ exercise: "Dominadas", plan: null, done: { sets: 1, avgKg: null } });
  });

  it("v3.7 AT4 · RIR plan y hecho: media de series efectivas, RPE→RIR, sin dato = null (nunca 0)", () => {
    const p = (rir: number | null, warm = false) => ({ reps: 5, weightKg: 80, rpe: null, isWarmup: warm, ...(rir != null ? { planRir: rir } : {}) });
    const r = planVsDone(
      [{ exercise: "Sentadilla", exerciseId: "sq", sets: [p(4, true), p(2), p(2), p(2)] }],
      [
        { exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 80, isWarmup: true, rir: 5 },
        { exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 80, isWarmup: false, rir: 1 },
        { exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 80, isWarmup: false, rpe: 9.5 }, // RIR 0,5
        { exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 80, isWarmup: false }, // sin dato: no entra
      ],
    );
    expect(r[0].plan?.rir).toBe(2);
    expect(r[0].done?.rir).toBe(0.8); // (1 + 0,5) / 2 = 0,75 → 0,8
    expect(r[0].rirDelta).toBe(-1.2);
  });
  it("sin RIR en un lado no hay diferencia", () => {
    const r = planVsDone([{ exercise: "Sentadilla", exerciseId: "sq", sets: [set(5, 80)] }], [{ exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 80, isWarmup: false, rir: 2 }]);
    expect(r[0].plan?.rir).toBeNull();
    expect(r[0].done?.rir).toBe(2);
    expect(r[0].rirDelta).toBeNull();
  });

  it("v3.21 · la descendente suma tonelaje, pero no es otra serie ni baja los kg o el RIR medios", () => {
    const done = (o: object) => ({ exerciseId: "sq", exercise: "Sentadilla", reps: 5, weightKg: 100, isWarmup: false, rir: 2, ...o });
    const [r] = planVsDone([], [done({}), done({ setType: "DROP", weightKg: 60, reps: 10, rir: 0 })]);
    expect(r.done).toMatchObject({ sets: 1, reps: 5, avgKg: 100, rir: 2, tonnage: 1100 });
  });
});
