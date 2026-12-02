/**
 * NE3 · Disponibilidad energética (EA) = (comido − kcal netas de las sesiones) ÷ masa libre de grasa (kcal/kg MLG).
 * Puro, determinista, sin IA. **Solo para la dueña**: depende de salud cifrada (ISAK) o de la báscula; `lib/ai/**` no lo importa.
 * No es un diagnóstico: orienta y manda a una profesional si es baja de forma sostenida.
 */
import type { Ffm } from "@/lib/health/ffm";

export type AvailabilityPrefs = { targetMale: number; targetFemale: number; low: number };
export type EaInput = { date: string; intakeKcal: number | null; exerciseKcal: number };
export type EaStatus = "optimal" | "reduced" | "low";
export type EaDayResult = { date: string; ea: number | null; intakeKcal: number | null; exerciseKcal: number };
export type AvailabilityResult =
  | { ok: false; reason: string; days: EaDayResult[]; missingDays: string[] }
  | { ok: true; ffmKg: number; ffmSource: Ffm["source"]; approximate: boolean; mean: number; target: number; low: number; status: EaStatus; days: EaDayResult[]; missingDays: string[] };

export const MIN_LOGGED_DAYS = 4;
/** Por debajo de esto el día no se considera registrado (un día con un café no es un día de comida). */
export const MIN_INTAKE_KCAL = 300;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Hombres que entrenan: `targetMale`; mujeres, «otro» y sin sexo: `targetFemale` (el valor más protector). */
export function eaTarget(sex: "MALE" | "FEMALE" | "OTHER" | null, p: AvailabilityPrefs): number {
  return sex === "MALE" ? p.targetMale : p.targetFemale;
}

export function eaStatus(ea: number, target: number, low: number): EaStatus {
  return ea < low ? "low" : ea < target ? "reduced" : "optimal";
}

export function availabilityWeek(days: EaInput[], ffm: Ffm | null, p: { target: number; low: number }): AvailabilityResult {
  const rows: EaDayResult[] = days.map((d) => {
    const logged = d.intakeKcal != null && d.intakeKcal > MIN_INTAKE_KCAL;
    return { date: d.date, intakeKcal: d.intakeKcal, exerciseKcal: d.exerciseKcal, ea: logged && ffm ? r1((d.intakeKcal! - d.exerciseKcal) / ffm.kg) : null };
  });
  const missingDays = days.filter((d) => !(d.intakeKcal != null && d.intakeKcal > MIN_INTAKE_KCAL)).map((d) => d.date);
  if (!ffm) return { ok: false, reason: "Falta la masa libre de grasa: una medición ISAK de los últimos 90 días o, si no, el peso y el % de grasa de la báscula (Recuperación).", days: rows, missingDays };
  const logged = rows.filter((d) => d.ea != null);
  if (logged.length < MIN_LOGGED_DAYS) return { ok: false, reason: `Registra la comida de al menos ${MIN_LOGGED_DAYS} de los últimos 7 días (llevas ${logged.length}).`, days: rows, missingDays };
  const mean = r1(logged.reduce((a, d) => a + d.ea!, 0) / logged.length);
  return { ok: true, ffmKg: r1(ffm.kg), ffmSource: ffm.source, approximate: ffm.approximate, mean, target: p.target, low: p.low, status: eaStatus(mean, p.target, p.low), days: rows, missingDays };
}
