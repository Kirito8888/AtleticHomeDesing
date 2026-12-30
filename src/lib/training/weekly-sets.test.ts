import { describe, expect, it } from "vitest";

import { addTallies, emptyTally, mondayOf, type MuscleInfo, tallySets, weeklyRows } from "./weekly-sets";

const squat: MuscleInfo = { name: "Sentadilla", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE"] };
const own: MuscleInfo = { name: "Mi ejercicio", primaryMuscle: null, secondaryMuscles: [] };
const clean: MuscleInfo = { name: "Cargada", primaryMuscle: "FULL_BODY", secondaryMuscles: [] };
const sets = (exercise: MuscleInfo, n: number, o = {}) => Array.from({ length: n }, () => ({ reps: 5, isWarmup: false, exercise, ...o }));

describe("series semanales por grupo", () => {
  it("cuenta efectivas: ni calentamiento, ni descendentes, ni series sin repeticiones", () => {
    const t = tallySets([...sets(squat, 3), ...sets(squat, 2, { isWarmup: true }), ...sets(squat, 2, { setType: "DROP" }), ...sets(squat, 1, { reps: 0 })]);
    expect(t.muscles).toEqual({ QUADS: { direct: 3, secondary: 0 }, GLUTES: { direct: 0, secondary: 3 }, CORE: { direct: 0, secondary: 3 } });
  });

  it("lo que no tiene grupo se dice aparte, no se reparte", () => {
    expect(tallySets(sets(own, 2))).toEqual({ muscles: {}, noMuscle: { "Mi ejercicio": 2 } });
  });

  it("sin pauta elegida no se compara", () => {
    expect(weeklyRows(tallySets(sets(squat, 3)), null).map((r) => [r.muscle, r.sets, r.status])).toEqual([["CORE", 1.5, null], ["QUADS", 3, null], ["GLUTES", 1.5, null]]);
  });

  it("frente a la pauta: por debajo, dentro y por encima, con lo que falta o sobra", () => {
    const goal = { goal: "hipertrofia", level: "intermedio", own: {} } as const; // 10–16
    const q = (n: number) => weeklyRows(tallySets(sets(squat, n)), goal).find((r) => r.muscle === "QUADS")!;
    expect([q(6), q(10), q(16), q(18)].map((r) => [r.status, r.diff])).toEqual([["below", 4], ["in", 0], ["in", 0], ["above", 2]]);
  });

  it("el rango propio manda y su grupo sale aunque esté a 0; «cuerpo entero» no se compara con la general", () => {
    const rows = weeklyRows(tallySets(sets(clean, 4)), { goal: "fuerza", level: "avanzado", own: { CALVES: { min: 3, max: 6 } } });
    expect(rows).toEqual([
      { muscle: "CALVES", direct: 0, secondary: 0, sets: 0, range: { min: 3, max: 6 }, status: "below", diff: 3 },
      { muscle: "FULL_BODY", direct: 4, secondary: 0, sets: 4, range: null, status: null, diff: 0 },
    ]);
  });

  it("suma lo guardado y lo del formulario sin tocar ninguno", () => {
    const a = tallySets(sets(squat, 2));
    expect(addTallies(a, tallySets([...sets(squat, 1), ...sets(own, 1)]))).toEqual({ muscles: { QUADS: { direct: 3, secondary: 0 }, GLUTES: { direct: 0, secondary: 3 }, CORE: { direct: 0, secondary: 3 } }, noMuscle: { "Mi ejercicio": 1 } });
    expect(a.muscles.QUADS!.direct).toBe(2);
    expect(addTallies(emptyTally(), emptyTally())).toEqual(emptyTally());
  });

  it("lunes de la semana", () => {
    expect([mondayOf("2026-12-28"), mondayOf("2027-01-03"), mondayOf(""), mondayOf("2026-13-40")]).toEqual(["2026-12-28", "2026-12-28", null, null]);
  });
});
