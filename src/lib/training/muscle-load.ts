// v3.29 F3 · Mapa de carga por músculo a partir de las series de fuerza (7 y 28 días). Puro.
// El color es número de series, nada más: ni activación, ni fatiga, ni riesgo de lesión.
import { type Muscle, type SetTally, type WeeklyRow, weeklyRows, type WeeklySetsGoal } from "./weekly-sets";

export const LOAD_DAYS = [7, 28] as const;
export type LoadDays = (typeof LOAD_DAYS)[number];
export type LoadTallies = Record<LoadDays, SetTally>;

export type LoadRow = WeeklyRow & { level: 0 | 1 | 2 | 3 | 4 };
/** `guide`: 1 por debajo, 3 dentro, 4 por encima. `relative`: cuartos del músculo con más series. */
export type LoadMap = { mode: "guide" | "relative"; rows: LoadRow[]; fullBody: number; top: Muscle | null };

/** Media por semana del periodo: 28 días son 4 semanas, y la pauta es semanal. */
export function perWeek(t: SetTally, days: LoadDays): SetTally {
  const w = days / 7;
  return { noMuscle: t.noMuscle, muscles: Object.fromEntries(Object.entries(t.muscles).map(([m, c]) => [m, { direct: c.direct / w, secondary: c.secondary / w }])) };
}

/** «Cuerpo entero» va aparte: no se sabe cómo se reparte y no se inventa. */
export function loadMap(t: SetTally, days: LoadDays, goal: WeeklySetsGoal | null): LoadMap {
  const all = weeklyRows(perWeek(t, days), goal);
  const rows = all.filter((r) => r.muscle !== "FULL_BODY");
  const max = Math.max(0, ...rows.map((r) => r.sets));
  const level = (r: WeeklyRow): LoadRow["level"] => {
    if (!r.sets) return 0;
    if (goal) return r.status === "below" ? 1 : r.status === "above" ? 4 : 3;
    return Math.ceil((r.sets / max) * 4) as LoadRow["level"];
  };
  return {
    mode: goal ? "guide" : "relative",
    rows: rows.map((r) => ({ ...r, level: level(r) })),
    fullBody: all.find((r) => r.muscle === "FULL_BODY")?.sets ?? 0,
    top: max ? rows.find((r) => r.sets === max)!.muscle : null,
  };
}
