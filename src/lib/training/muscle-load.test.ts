import { describe, expect, it } from "vitest";

import { loadMap } from "./muscle-load";
import type { SetTally, WeeklySetsGoal } from "./weekly-sets";

const t: SetTally = { muscles: { CHEST: { direct: 8, secondary: 0 }, TRICEPS: { direct: 0, secondary: 8 }, QUADS: { direct: 2, secondary: 0 }, FULL_BODY: { direct: 3, secondary: 0 } }, noMuscle: {} };
const goal: WeeklySetsGoal = { goal: "hipertrofia", level: "intermedio", own: { CHEST: { min: 4, max: 6 }, TRICEPS: { min: 3, max: 5 }, QUADS: { min: 4, max: 8 }, CALVES: { min: 4, max: 8 } } };
const levels = (m: ReturnType<typeof loadMap>) => Object.fromEntries(m.rows.map((r) => [r.muscle, r.level]));

describe("mapa de carga", () => {
  it("con pauta: por debajo, dentro y por encima; a cero no se pinta", () => {
    const m = loadMap(t, 7, goal);
    expect(m.mode).toBe("guide");
    expect(levels(m)).toEqual({ CHEST: 4, TRICEPS: 3, QUADS: 1, CALVES: 0 });
  });

  it("28 días se comparan con la pauta semanal por su media", () => {
    const m = loadMap(t, 28, goal);
    expect(m.rows.find((r) => r.muscle === "CHEST")?.sets).toBe(2);
    expect(levels(m).CHEST).toBe(1);
  });

  it("sin pauta: escala relativa al músculo con más series", () => {
    const m = loadMap(t, 7, null);
    expect(m).toMatchObject({ mode: "relative", top: "CHEST", fullBody: 3 });
    expect(levels(m)).toEqual({ CHEST: 4, TRICEPS: 2, QUADS: 1 });
  });

  it("«cuerpo entero» no se reparte, y sin series no hay nada que pintar", () => {
    expect(loadMap(t, 7, null).rows.some((r) => r.muscle === "FULL_BODY")).toBe(false);
    expect(loadMap({ muscles: {}, noMuscle: {} }, 7, null)).toEqual({ mode: "relative", rows: [], fullBody: 0, top: null });
  });
});
