/**
 * v3.8 AT7b · Ajuste de kcal por medidas. **Puro, determinista y sin IA; solo para la dueña.**
 *
 * La regla opcional `measure-adjust` (AT1; sin valores por defecto) dice «si la cintura / la suma de pliegues / el
 * peso sube o baja X en N semanas, propón cambiar Y kcal». Aquí solo se calcula un BORRADOR: nada cambia hasta que la
 * usuaria pulse «Aceptar» y el servidor lo vuelva a calcular. Límites fijos (no son umbrales personales):
 * - referencia = gasto estimado (`expenditure.ts`); sin ella, no hay borrador (nunca se inventa);
 * - cambio ≤ `MAX_WEEKLY_CHANGE` kcal por vez, déficit ≤ `MAX_DEFICIT` y superávit ≤ `MAX_SURPLUS` sobre el gasto (`goalOffset`);
 * - barreras de `weight-goal.ts` (IMC ≥ 18,5, ≤ 1 % del peso por semana, el sentido del peso objetivo);
 * - menores de 18 años y sin fecha de nacimiento: solo mantener (nada que proponer).
 */
import { type GoalMacros, goalMacrosFor, goalOffset, KCAL_PER_KG, MAX_WEEKLY_CHANGE } from "./expenditure";
import { bmi, checkWeightGoal, MAX_WEEKLY_RATE_PCT, MIN_TARGET_BMI } from "./weight-goal";

export type MeasureMetric = "waist" | "skinfolds" | "weight";
export type MeasureAdjustParams = { metric: MeasureMetric; when: "up" | "down"; change: number; weeks: number; kcal: number };
export type MeasurePoint = { date: string; value: number };

export const METRIC_UNIT: Record<MeasureMetric, string> = { waist: "cm", skinfolds: "mm", weight: "kg" };
export const METRIC_NAME: Record<MeasureMetric, string> = { waist: "la cintura", skinfolds: "la suma de pliegues", weight: "el peso" };
/** Un ajuste aceptado cada 7 días como mucho (coherente con el tope de cambio semanal). */
export const MIN_DAYS_BETWEEN = 7;
/** La última medida no puede ser más vieja que esto (días) para disparar la regla. */
export const MAX_STALE_DAYS = 21;

const DAY = 864e5;
const ms = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const round10 = (n: number) => Math.round(n / 10) * 10;
const r1 = (n: number) => Math.round(n * 10) / 10;
const es = (n: number) => String(r1(n)).replace(".", ",");

/**
 * Cambio de una medida: última toma frente a la más reciente que tenga al menos `weeks` semanas de antelación.
 * Sin las dos (o con la última demasiado vieja) = null: nunca 0.
 */
export function measureShift(points: MeasurePoint[], weeks: number, today: string): { from: MeasurePoint; to: MeasurePoint; diff: number } | null {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const to = sorted.at(-1);
  if (!to || (ms(today) - ms(to.date)) / DAY > MAX_STALE_DAYS) return null;
  const from = [...sorted].reverse().find((p) => (ms(to.date) - ms(p.date)) / DAY >= weeks * 7 - 1e-9);
  return from ? { from, to, diff: r1(to.value - from.value) } : null;
}

export type NoneCode = "maintain_only" | "paused" | "model_active" | "calibrating" | "no_data" | "not_triggered" | "recent" | "barrier" | "no_room";
export type AdjustDraft =
  | { status: "none"; code: NoneCode; reason: string }
  | { status: "draft"; fromKcal: number; goal: GoalMacros; deltaKcal: number; maintenanceKcal: number; capped: boolean; why: string };

export type AdjustInput = {
  params: MeasureAdjustParams;
  today: string;
  /** Puntos ya preparados por medida (la cintura y los pliegues salen de las medidas del domingo; el peso, de medias semanales). */
  points: Record<MeasureMetric, MeasurePoint[]>;
  /** Años cumplidos; null = sin fecha de nacimiento. */
  age: number | null;
  /** Gasto estimado (kcal/día) de `estimateExpenditure`; null = aún calibrando. */
  maintenanceKcal: number | null;
  trendWeightKg: number | null;
  /** Objetivo manual vigente; null = no hay. */
  current: GoalMacros | null;
  /** El modelo de energía manda el objetivo del día: sin objetivo manual no se ofrece (crearlo lo apagaría en silencio). */
  modelEnabled: boolean;
  /** Embarazo o posparto: pausado, como los avisos de peso. */
  paused: boolean;
  /** Último día aceptado (AAAA-MM-DD) o null. */
  lastAcceptedAt: string | null;
  weightKg: number | null;
  heightCm: number | null;
  weightGoal: { targetKg: number; weeklyRateKg: number } | null;
};

const none = (code: NoneCode, reason: string): AdjustDraft => ({ status: "none", code, reason });

export function measureAdjustDraft(i: AdjustInput): AdjustDraft {
  const { params: p } = i;
  if (i.age == null) return none("maintain_only", "Sin fecha de nacimiento (Ajustes → Perfil) solo se puede mantener: no se propone cambiar las kcal.");
  if (i.age < 18) return none("maintain_only", "Antes de los 18 años solo se propone mantener: crecer y entrenar necesitan energía. Si quieres cambiar de peso, hazlo con un profesional sanitario.");
  if (i.paused) return none("paused", "Pausado durante el embarazo o el posparto: no se proponen cambios de kcal por medidas.");
  if (i.modelEnabled && !i.current) return none("model_active", "Tu objetivo sale del modelo de energía: ajústalo con su calibración (Gasto energético). Un objetivo manual lo apagaría sin avisar.");
  if (i.maintenanceKcal == null) return none("calibrating", "Aún calibrando: sin tu gasto estimado (3 semanas de comida y peso) no se puede garantizar que el cambio quede dentro de los topes.");
  const shift = measureShift(i.points[p.metric], p.weeks, i.today);
  if (!shift) return none("no_data", `Faltan medidas de ${METRIC_NAME[p.metric]}: hacen falta una reciente y otra de hace al menos ${p.weeks} semana${p.weeks === 1 ? "" : "s"}.`);
  const hit = p.when === "up" ? shift.diff >= p.change : shift.diff <= -p.change;
  if (!hit) return none("not_triggered", `${cap(METRIC_NAME[p.metric])} ha cambiado ${shift.diff > 0 ? "+" : ""}${es(shift.diff)} ${METRIC_UNIT[p.metric]} en ${p.weeks} semana${p.weeks === 1 ? "" : "s"}: tu regla pide ${p.when === "up" ? "una subida" : "una bajada"} de ${es(p.change)} ${METRIC_UNIT[p.metric]}.`);
  if (i.lastAcceptedAt && (ms(i.today) - ms(i.lastAcceptedAt)) / DAY < MIN_DAYS_BETWEEN) return none("recent", `Ya aceptaste un ajuste el ${i.lastAcceptedAt}: espera ${MIN_DAYS_BETWEEN} días entre ajustes.`);

  const est = i.maintenanceKcal;
  const from = i.current?.kcal ?? round10(est);
  const step = Math.max(-MAX_WEEKLY_CHANGE, Math.min(MAX_WEEKLY_CHANGE, p.kcal));
  let lo = est + goalOffset("lose", i.age); // déficit máximo
  let hi = est + goalOffset("gain", i.age); // superávit máximo

  // Barreras de weight-goal.ts
  if (i.weightGoal) {
    const check = checkWeightGoal({ currentKg: i.weightKg, heightCm: i.heightCm, age: i.age, targetKg: i.weightGoal.targetKg, weeklyRateKg: i.weightGoal.weeklyRateKg });
    if (!check.ok) return none("barrier", check.message);
    if (check.direction === "lose") hi = Math.min(hi, est);
    else if (check.direction === "gain") lo = Math.max(lo, est);
    else {
      lo = Math.min(from, est);
      hi = Math.max(from, est);
      // mantener: solo se puede ir hacia el gasto, nunca alejarse de él
    }
    const perDay = (check.effectiveRateKg * KCAL_PER_KG) / 7;
    if (check.direction === "lose") lo = Math.max(lo, est - perDay);
    if (check.direction === "gain") hi = Math.min(hi, est + perDay);
  } else {
    // Sin peso objetivo: un déficit exige peso y altura, IMC actual ≥ 18,5 y ritmo ≤ 1 % por semana
    const deficit = est - Math.max(lo, Math.min(hi, from + step));
    if (deficit > 0) {
      if (i.weightKg == null || !(i.weightKg > 0)) return none("barrier", "Falta tu peso actual: sin él no se puede comprobar que un déficit sea seguro. Anótalo en Recuperación.");
      if (i.heightCm == null || !(i.heightCm > 0)) return none("barrier", "Falta tu altura (Ajustes → Perfil): sin ella no se puede comprobar que un déficit sea seguro.");
      if (bmi(i.weightKg, i.heightCm) < MIN_TARGET_BMI) return none("barrier", `Tu IMC actual está por debajo de ${String(MIN_TARGET_BMI).replace(".", ",")}: no se propone ningún déficit. Consulta con un profesional sanitario.`);
      if (((deficit * 7) / KCAL_PER_KG / i.weightKg) * 100 > MAX_WEEKLY_RATE_PCT) return none("barrier", `Ese déficit supondría más del ${MAX_WEEKLY_RATE_PCT} % de tu peso por semana: no se propone.`);
    }
  }
  if (lo > hi) return none("barrier", "Con tu peso objetivo no hay margen para un cambio de kcal por medidas.");

  const wanted = from + step;
  const target = round10(Math.max(Math.ceil(lo / 10) * 10, Math.min(Math.floor(hi / 10) * 10, wanted)));
  const delta = target - from;
  if (Math.abs(delta) < 10) return none("no_room", "Ya estás en el límite de seguridad respecto a tu gasto estimado: no hay cambio que proponer.");
  const capped = target !== round10(wanted) || step !== p.kcal;
  const why = `${cap(METRIC_NAME[p.metric])} ${shift.diff > 0 ? "+" : ""}${es(shift.diff)} ${METRIC_UNIT[p.metric]} en ${p.weeks} semana${p.weeks === 1 ? "" : "s"} (${shift.from.date} → ${shift.to.date}), como pide tu regla. Gasto estimado ${Math.round(est)} kcal.`;
  return { status: "draft", fromKcal: from, goal: goalMacrosFor(target, i.current, i.trendWeightKg ?? i.weightKg ?? 70), deltaKcal: delta, maintenanceKcal: est, capped, why };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

