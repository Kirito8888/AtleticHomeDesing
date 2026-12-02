/**
 * NE3 · «Lo que te queda hoy». Puro. Con lo ya anotado recalcula los macros que faltan: si la grasa va por encima del
 * objetivo, se quitan hidratos (10 g de grasa = 90 kcal = 22,5 g de hidratos) sin bajar del mínimo de hidratos del día
 * (`macroFloors`) y sin que la grasa pase del 35 % de las kcal. Si no cabe, avisa: nunca recorta por debajo del mínimo.
 */
export const FAT_CARB_RATIO = 2.25;
export const MAX_FAT_PCT = 35;

type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number };
export type Remaining = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Hidratos quitados del objetivo por la grasa de más (0 si no hay). */
  carbsTrimmedG: number;
  warnings: string[];
};

const pos = (n: number) => Math.max(0, Math.round(n));

export function remainingToday(i: { goal: Macros; eaten: Macros; carbsFloorG: number | null }): Remaining {
  const warnings: string[] = [];
  const { goal, eaten } = i;
  const fatOver = Math.max(0, eaten.fatG - goal.fatG);
  let carbsGoal = goal.carbsG;
  let trimmed = 0;
  if (fatOver > 0) {
    const want = fatOver * FAT_CARB_RATIO;
    const floor = i.carbsFloorG ?? 0;
    const room = Math.max(0, goal.carbsG - floor);
    trimmed = Math.min(want, room);
    carbsGoal = goal.carbsG - trimmed;
    if (i.carbsFloorG == null) warnings.push("Sin tu peso no hay mínimo de hidratos: se quitan los que corresponden, revísalo.");
    if (trimmed < want - 0.5) {
      warnings.push(`No cabe compensar toda la grasa de más: harían falta ${Math.round(want)} g menos de hidratos y tu mínimo del día es ${Math.round(floor)} g. Te pasarás ${Math.round((want - trimmed) / FAT_CARB_RATIO * 9)} kcal; no se recorta por debajo del mínimo.`);
    }
  }
  const fatKcalPct = goal.kcal > 0 ? ((eaten.fatG * 9) / goal.kcal) * 100 : 0;
  const fatCapG = (goal.kcal * MAX_FAT_PCT) / 100 / 9;
  let fat = pos(goal.fatG - eaten.fatG);
  if (eaten.fatG >= fatCapG - 0.5 || fatKcalPct > MAX_FAT_PCT) {
    fat = 0;
    warnings.push(`La grasa ya llega al ${MAX_FAT_PCT} % de tus kcal del día: no queda margen.`);
  } else if (eaten.fatG + fat > fatCapG) fat = pos(fatCapG - eaten.fatG);
  return {
    kcal: pos(goal.kcal - eaten.kcal),
    proteinG: pos(goal.proteinG - eaten.proteinG),
    carbsG: pos(carbsGoal - eaten.carbsG),
    fatG: fat,
    carbsTrimmedG: Math.round(trimmed),
    warnings,
  };
}
