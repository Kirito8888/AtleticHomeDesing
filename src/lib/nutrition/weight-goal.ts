/**
 * Bloque NC8 · barreras del peso objetivo. **Puro, determinista y sin IA.** Son topes fijos de seguridad (no
 * umbrales personales), junto a `goalOffset` de `expenditure.ts`:
 * - IMC objetivo < 18,5 → bloqueado (salvo que el objetivo sea SUBIR de peso hacia ese rango).
 * - Ritmo > 1 % del peso actual por semana → bloqueado.
 * - Menores de 18 años (o sin fecha de nacimiento) → solo mantener el peso actual.
 * Nunca se inventa un dato: sin altura o sin peso se dice cuál falta.
 */
import { KCAL_PER_KG, MAX_DEFICIT, MAX_SURPLUS } from "./expenditure";

export const MIN_TARGET_BMI = 18.5;
export const MAX_WEEKLY_RATE_PCT = 1;
/** Tolerancia para considerar «mantener» (kg). */
export const MAINTAIN_TOLERANCE_KG = 0.1;

export type WeightGoalCode = "missing_weight" | "missing_height" | "missing_birthdate" | "minor_maintain_only" | "bmi_too_low" | "rate_too_fast" | "invalid";
export type Direction = "lose" | "gain" | "maintain";

export const bmi = (kg: number, heightCm: number) => kg / (heightCm / 100) ** 2;
const round1 = (n: number) => Math.round(n * 10) / 10;

export type WeightGoalInput = {
  currentKg: number | null;
  heightCm: number | null;
  /** Años cumplidos; null = sin fecha de nacimiento. */
  age: number | null;
  targetKg: number;
  /** kg por semana, positivo (sentido por la diferencia con el peso actual). */
  weeklyRateKg: number;
};
export type WeightGoalCheck =
  | { ok: true; direction: Direction; targetBmi: number; ratePct: number; effectiveRateKg: number; cappedByKcal: boolean; weeks: number | null; kcalPerDay: number }
  | { ok: false; code: WeightGoalCode; message: string };

const no = (code: WeightGoalCode, message: string): WeightGoalCheck => ({ ok: false, code, message });

export function checkWeightGoal(i: WeightGoalInput): WeightGoalCheck {
  if (!(i.targetKg > 0) || !(i.weeklyRateKg >= 0)) return no("invalid", "Revisa el peso objetivo y el ritmo.");
  if (i.currentKg == null || !(i.currentKg > 0)) return no("missing_weight", "Falta tu peso actual: anótalo en Recuperación o en tu perfil.");
  if (i.heightCm == null || !(i.heightCm > 0)) return no("missing_height", "Falta tu altura (Ajustes → Perfil): sin ella no se puede calcular el IMC objetivo.");
  const diff = i.targetKg - i.currentKg;
  const direction: Direction = Math.abs(diff) <= MAINTAIN_TOLERANCE_KG ? "maintain" : diff < 0 ? "lose" : "gain";
  if (direction !== "maintain") {
    if (i.age == null) return no("missing_birthdate", "Para fijar un cambio de peso necesitamos tu fecha de nacimiento (Ajustes → Perfil): antes de los 18 años solo se puede mantener.");
    if (i.age < 18) return no("minor_maintain_only", "Antes de los 18 años solo se puede mantener el peso: crecer y entrenar necesitan energía. Si quieres cambiarlo, hazlo con un profesional sanitario.");
  }
  const rawBmi = bmi(i.targetKg, i.heightCm);
  const targetBmi = round1(rawBmi);
  // Se compara el valor sin redondear: 18,47 no es «18,5»
  if (rawBmi < MIN_TARGET_BMI && direction !== "gain") {
    return no("bmi_too_low", `Con ese peso tu IMC sería ${String(Math.floor(rawBmi * 10) / 10).replace(".", ",")}, por debajo de ${String(MIN_TARGET_BMI).replace(".", ",")} (bajo peso). No se fija: elige un objetivo con IMC de ${String(MIN_TARGET_BMI).replace(".", ",")} o más, o consulta con un profesional sanitario.`);
  }
  const ratePct = (i.weeklyRateKg / i.currentKg) * 100;
  if (direction !== "maintain" && ratePct > MAX_WEEKLY_RATE_PCT + 1e-9) {
    return no("rate_too_fast", `Ese ritmo es el ${String(round1(ratePct)).replace(".", ",")} % de tu peso por semana; el máximo seguro es el ${MAX_WEEKLY_RATE_PCT} % (unos ${String(Math.round(i.currentKg * MAX_WEEKLY_RATE_PCT) / 100).replace(".", ",")} kg/semana). Elige un ritmo menor.`);
  }
  // Ritmo real que permiten los topes de kcal de expenditure.ts
  const capKcal = direction === "lose" ? MAX_DEFICIT : MAX_SURPLUS;
  const capRateKg = (capKcal * 7) / KCAL_PER_KG;
  const effectiveRateKg = direction === "maintain" ? 0 : Math.min(i.weeklyRateKg, capRateKg);
  const weeks = direction === "maintain" || effectiveRateKg <= 0 ? null : Math.ceil(Math.abs(diff) / effectiveRateKg);
  return { ok: true, direction, targetBmi, ratePct: round1(ratePct), effectiveRateKg: Math.round(effectiveRateKg * 100) / 100, cappedByKcal: direction !== "maintain" && i.weeklyRateKg > capRateKg, weeks, kcalPerDay: direction === "maintain" ? 0 : direction === "lose" ? -capKcal : capKcal };
}
