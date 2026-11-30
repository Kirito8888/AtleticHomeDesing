/**
 * Bloque NE2 · plan de macros por días. **Puro, determinista y sin IA.**
 *
 * Cada macro se fija en la unidad que quieras (mínimo calculado con tus datos, gramos, g/kg, kcal o % de las kcal
 * del día). Uno de los tres (el «resto») absorbe la diferencia de kcal cuando cambia el gasto. Bajo el mínimo la
 * app avisa y deja; si las kcal no llegan para los mínimos, suben hasta cubrirlos (comer poco entrenando afecta
 * al rendimiento y a la salud).
 */
import { DEFAULT_FLOORS, type DayPlan, type Floors, isDayPlan, type KcalSpec, type MacroSpec, type MacroUnit } from "./macro-plan-shared";
import type { SessionKind } from "./macro-rules";

export const UNITS = ["min", "g", "gkg", "kcal", "pct"] as const;
export type { DayPlan, Floors, KcalSpec, MacroSpec, MacroUnit };
export { DEFAULT_FLOORS, isDayPlan };
export type Flex = "carbs" | "fat" | "proportional" | "none";
export type MacroKey = "protein" | "carbs" | "fat";

export const UNIT_LABEL: Record<MacroUnit, string> = { min: "Mín", g: "g", gkg: "g/kg", kcal: "kcal", pct: "%" };
export const FLEX_LABEL: Record<Flex, string> = { carbs: "Hidratos", fat: "Grasa", proportional: "Proporcional", none: "Ninguno" };
export const DEFAULT_DAY_PLAN: DayPlan = { kcal: { mode: "auto" }, protein: { unit: "min", value: 0 }, carbs: { unit: "min", value: 0 }, fat: { unit: "min", value: 0 } };
export const MIN_FAT_PCT = 20;

/** Plan que manda un día: el de esa fecha (marcado a mano) o, en modo «plan», el de su día de la semana. */
export function planFor(prefs: { macroMode: string; macroPlan: { byWeekday: Partial<Record<string, DayPlan>> }; nutritionDayTargets: Record<string, unknown> }, isoDay: string, weekday: number): DayPlan | null {
  const entry = prefs.nutritionDayTargets[isoDay];
  if (isDayPlan(entry)) return entry;
  if (prefs.macroMode === "plan") return prefs.macroPlan.byWeekday[String(weekday)] ?? DEFAULT_DAY_PLAN;
  return null;
}

export type FloorsG = { proteinG: number; carbsG: number; fatG: number };
export type PlanResult =
  | { ok: true; kcal: number; proteinG: number; carbsG: number; fatG: number; warnings: string[]; floorsG: FloorsG; raisedKcal: boolean }
  | { ok: false; reason: string };

const KCAL_PER = { protein: 4, carbs: 4, fat: 9 } as const;
const LABEL: Record<MacroKey, string> = { protein: "La proteína queda", carbs: "Los hidratos quedan", fat: "La grasa queda" };

/** Mínimos del día en gramos con tu peso, el tipo de día y las kcal (la grasa nunca baja del 20 % de las kcal). */
export function floorsInGrams(floors: Floors, weightKg: number, kind: SessionKind, kcal: number): FloorsG {
  return {
    proteinG: Math.round(floors.proteinGKg * weightKg),
    carbsG: Math.round(floors.carbsGKg[kind] * weightKg),
    fatG: Math.max(Math.round(floors.fatGKg * weightKg), Math.ceil((kcal * MIN_FAT_PCT) / 100 / KCAL_PER.fat)),
  };
}

function toGrams(spec: MacroSpec, key: MacroKey, kcal: number, weightKg: number, f: FloorsG): number {
  const per = KCAL_PER[key];
  const floor = key === "protein" ? f.proteinG : key === "carbs" ? f.carbsG : f.fatG;
  switch (spec.unit) {
    case "min": return floor;
    case "g": return spec.value;
    case "gkg": return spec.value * weightKg;
    case "kcal": return spec.value / per;
    case "pct": return (kcal * spec.value) / 100 / per;
  }
}

/**
 * Resuelve un día. `autoKcal` = las kcal del día cuando el plan dice «auto» (el gasto de NE o, sin él, el
 * objetivo general); `null` sin ellas. Siempre devuelve gramos enteros que cuadran con las kcal (±5).
 */
export function resolveDayPlan(i: { plan: DayPlan; autoKcal: number | null; weightKg: number | null; kind: SessionKind; floors: Floors; flex: Flex }): PlanResult {
  const { plan } = i;
  const flex: Flex = plan.flex ?? i.flex;
  let kcal = plan.kcal.mode === "fixed" ? plan.kcal.value : i.autoKcal;
  if (kcal == null || !(kcal > 0)) return { ok: false, reason: "Faltan las kcal del día: activa el cálculo automático o fíjalas a mano." };
  // Sin peso se puede repartir en g, kcal o %; los mínimos y los g/kg sí lo necesitan
  const hasWeight = i.weightKg != null && i.weightKg > 0;
  const usedKeys: MacroKey[] = flex === "carbs" ? ["protein", "fat"] : flex === "fat" ? ["protein", "carbs"] : ["protein", "carbs", "fat"]; // proporcional y ninguno usan los tres
  if (!hasWeight && usedKeys.some((k) => plan[k].unit === "min" || plan[k].unit === "gkg")) {
    return { ok: false, reason: "Falta tu peso para usar los mínimos y los g/kg: complétalo en Recuperación o en tu perfil, o usa g, kcal o %." };
  }
  const w = hasWeight ? i.weightKg! : 0;
  const warnings: string[] = [];
  let raisedKcal = false;

  // 1 · Si las kcal no llegan para los mínimos, suben hasta cubrirlos
  let floorsG = floorsInGrams(i.floors, w, i.kind, kcal);
  const floorKcal = floorsG.proteinG * 4 + floorsG.carbsG * 4 + floorsG.fatG * 9;
  if (kcal < floorKcal) {
    warnings.push(`Con ${Math.round(kcal)} kcal no se cubren tus mínimos (proteína, hidratos y grasa): el objetivo sube a ${Math.round(floorKcal)} kcal.`);
    kcal = floorKcal;
    raisedKcal = true;
    floorsG = floorsInGrams(i.floors, w, i.kind, kcal);
  }

  // 2a · Los tres en %: reparto directo de las kcal (no hay «resto»: lo que suman manda)
  const allPct = plan.protein.unit === "pct" && plan.carbs.unit === "pct" && plan.fat.unit === "pct";
  if (allPct) {
    const sum = plan.protein.value + plan.carbs.value + plan.fat.value;
    if (Math.abs(sum - 100) > 0.5) {
      warnings.push(sum < 100 ? `Los porcentajes suman ${Math.round(sum)} %: faltan ${Math.round(100 - sum)} % (unas ${Math.round((kcal * (100 - sum)) / 100)} kcal sin repartir).` : `Los porcentajes suman ${Math.round(sum)} %: sobran ${Math.round(sum - 100)} %.`);
    }
    const pg = { proteinG: Math.round(toGrams(plan.protein, "protein", kcal, w, floorsG)), carbsG: Math.round(toGrams(plan.carbs, "carbs", kcal, w, floorsG)), fatG: Math.round(toGrams(plan.fat, "fat", kcal, w, floorsG)) };
    return finish(pg, kcal, warnings, floorsG, raisedKcal);
  }

  // 2b · Ninguno: los tres fijos; las kcal del día son lo que suman (con aviso si se alejan del objetivo)
  if (flex === "none") {
    const pg = { proteinG: Math.round(Math.max(0, toGrams(plan.protein, "protein", kcal, w, floorsG))), carbsG: Math.round(Math.max(0, toGrams(plan.carbs, "carbs", kcal, w, floorsG))), fatG: Math.round(Math.max(0, toGrams(plan.fat, "fat", kcal, w, floorsG))) };
    const total = pg.proteinG * 4 + pg.carbsG * 4 + pg.fatG * 9;
    if (Math.abs(total - kcal) > 50) warnings.push(`Tus macros suman ${total} kcal; el objetivo del día era ${Math.round(kcal)} kcal. Manda lo que has puesto.`);
    return finish(pg, total, warnings, floorsG, raisedKcal);
  }

  // 2 · Los dos macros fijos a gramos; el «resto» lo calcula la diferencia
  const g: Record<MacroKey, number> = { protein: 0, carbs: 0, fat: 0 };
  const fixedKeys: MacroKey[] = flex === "carbs" ? ["protein", "fat"] : flex === "fat" ? ["protein", "carbs"] : ["protein"];
  for (const k of fixedKeys) g[k] = Math.max(0, toGrams(plan[k], k, kcal, w, floorsG));
  const fixedKcal = fixedKeys.reduce((a, k) => a + g[k] * KCAL_PER[k], 0);
  let rest = kcal - fixedKcal;
  if (rest < 0) {
    warnings.push(`Tus macros suman ${Math.round(fixedKcal)} kcal, más que el objetivo (${Math.round(kcal)}): el objetivo sube a ${Math.round(fixedKcal)} kcal.`);
    kcal = fixedKcal;
    raisedKcal = true;
    rest = 0;
  }
  if (flex === "carbs") g.carbs = rest / 4;
  else if (flex === "fat") g.fat = rest / 9;
  else {
    // Proporcional: la proteína queda fija y los hidratos y la grasa se escalan juntos hasta llenar las kcal
    const c = Math.max(0, toGrams(plan.carbs, "carbs", kcal, w, floorsG)) * 4;
    const f = Math.max(0, toGrams(plan.fat, "fat", kcal, w, floorsG)) * 9;
    const share = c + f > 0 ? c / (c + f) : 1;
    g.carbs = (rest * share) / 4;
    g.fat = (rest * (1 - share)) / 9;
  }

  return finish({ proteinG: Math.round(g.protein), carbsG: Math.round(g.carbs), fatG: Math.round(g.fat) }, kcal, warnings, floorsG, raisedKcal);
}

/** Cierre común: avisa de lo que queda por debajo de su mínimo (y lo deja). */
function finish(out: { proteinG: number; carbsG: number; fatG: number }, kcal: number, warnings: string[], floorsG: FloorsG, raisedKcal: boolean): PlanResult {
  const floorOf: Record<MacroKey, number> = { protein: floorsG.proteinG, carbs: floorsG.carbsG, fat: floorsG.fatG };
  const gramsOf: Record<MacroKey, number> = { protein: out.proteinG, carbs: out.carbsG, fat: out.fatG };
  for (const k of ["protein", "carbs", "fat"] as const) {
    if (gramsOf[k] < floorOf[k]) warnings.push(`${LABEL[k]} (${gramsOf[k]} g) por debajo de tu mínimo (${floorOf[k]} g).`);
  }
  return { ok: true, kcal: Math.round(kcal), ...out, warnings, floorsG, raisedKcal };
}
