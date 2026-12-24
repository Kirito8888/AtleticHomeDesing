/**
 * Bloque NE · energía y macros adaptativos. **Determinista, local y sin IA; solo para la dueña.**
 *
 * Ninguna fórmula da el basal «exacto»: Mifflin-St Jeor se equivoca ±10 % en una persona y las kcal de un
 * reloj o de la FC entre un 15 y un 30 %. Por eso las fórmulas son el punto de partida y la calibración con
 * peso + comida (`expenditure.ts`) corrige un único factor, con tope y solo tras «Aceptar».
 */
import { type EnergyGoal, goalOffset } from "./expenditure";
import type { SessionKind } from "./macro-rules";

export type SexKey = "MALE" | "FEMALE" | "OTHER";

// ---------------------------------------------------------------- basal

export type BmrMethod = "cunningham" | "mifflin";
export type Bmr =
  | { kcal: number; method: BmrMethod; errorPct: number; note: string | null; missing: [] }
  | { kcal: null; method: null; errorPct: null; note: null; missing: string[] };

/**
 * Basal (kcal/día). Con masa magra: Cunningham (500 + 22 × MM). Si no: Mifflin-St Jeor. Si falta un dato
 * no se inventa nada: se dice qué falta. Sexo «otro»: media de las dos constantes de Mifflin, con aviso.
 */
export function bmr(i: { sex: SexKey | null; heightCm: number | null; weightKg: number | null; age: number | null; leanMassKg?: number | null }): Bmr {
  if (i.leanMassKg != null && i.leanMassKg > 20 && i.leanMassKg < 150) {
    return { kcal: Math.round(500 + 22 * i.leanMassKg), method: "cunningham", errorPct: 7, note: null, missing: [] };
  }
  const missing: string[] = [];
  if (i.weightKg == null || i.weightKg <= 0) missing.push("peso");
  if (i.heightCm == null || i.heightCm <= 0) missing.push("talla");
  if (i.age == null) missing.push("fecha de nacimiento");
  if (i.sex == null) missing.push("sexo");
  if (missing.length) return { kcal: null, method: null, errorPct: null, note: null, missing };
  const c = i.sex === "MALE" ? 5 : i.sex === "FEMALE" ? -161 : -78;
  const kcal = 10 * i.weightKg! + 6.25 * i.heightCm! - 5 * i.age! + c;
  return {
    kcal: Math.round(kcal),
    method: "mifflin",
    errorPct: 10,
    note: i.sex === "OTHER" ? "Con sexo «otro» se usa la media de las dos constantes: el margen es mayor." : null,
    missing: [],
  };
}

// ---------------------------------------------------------------- sesiones

export type SessionEnergyInput = {
  id: string;
  title: string;
  status: "PLANNED" | "COMPLETED";
  type: "TRACK" | "TECHNICAL" | "STRENGTH" | "MIXED";
  modality: string | null;
  durationSec: number | null;
  sessionRpe: number | null;
  distanceM: number | null;
  hrAvg: number | null;
  /** kcal activas del reloj o anotadas a mano. */
  kcal: number | null;
  /** «device» si vino de Apple (source = APPLE_FITNESS), «manual» si la usuaria la escribió. */
  kcalFrom: "device" | "manual";
};
export type SessionEnergy = { id: string; title: string; kcal: number; source: "device" | "manual" | "hr" | "met" | "none"; planned: boolean; warning: string | null };

const MET_BASE: Record<string, number> = { SPRINT: 8, HURDLES: 8, WALK: 3.5, CYCLE: 7.5, SWIM: 7, ROW: 7, OTHER: 5 };
const MET_TYPE: Record<string, number> = { STRENGTH: 5, TECHNICAL: 4.5, MIXED: 5.5, TRACK: 6 };

/** MET de una sesión: correr ≈ km/h; resto por tabla corta (Compendio de Actividades). El RPE lo modula ±15 %. */
export function sessionMet(s: Pick<SessionEnergyInput, "type" | "modality" | "durationSec" | "distanceM" | "sessionRpe">): number {
  let met = MET_TYPE[s.type] ?? 5;
  if (s.type === "TRACK" && s.modality) {
    if (s.modality === "RUN" && s.distanceM && s.durationSec) {
      const kmh = s.distanceM / 1000 / (s.durationSec / 3600);
      met = kmh >= 6 && kmh <= 24 ? kmh : 8.3;
    } else met = MET_BASE[s.modality] ?? (s.modality === "RUN" ? 8.3 : 6);
  }
  const mult = s.sessionRpe == null ? 1 : 0.85 + 0.03 * Math.min(10, Math.max(1, s.sessionRpe));
  return Math.max(1.5, Math.round(met * mult * 10) / 10);
}

/** Keytel (2005), kcal brutas por minuto con FC; válido de forma razonable con FC media entre 90 y 190. */
export function keytelKcalPerMin(hr: number, weightKg: number, age: number, sex: SexKey): number {
  const male = sex === "MALE" || sex === "OTHER";
  const perMin = male ? (-55.0969 + 0.6309 * hr + 0.1988 * weightKg + 0.2017 * age) / 4.184 : (-20.4022 + 0.4472 * hr - 0.1263 * weightKg + 0.074 * age) / 4.184;
  return perMin;
}

/**
 * kcal **netas** de una sesión (lo que añade al gasto del día, sin contar otra vez lo que el día ya cuenta).
 * Prioridad: kcal del reloj/anotadas (se toman como activas) > Keytel con FC > MET. Sin duración: 0 y aviso.
 *
 * Los tres caminos dan primero kcal **activas** (por encima del reposo: el reloj ya las da así; Keytel resta el basal y MET resta
 * 1 MET) y a todos se les descuenta lo mismo: `(factor − 1) × basal/1440 × min`, la actividad diaria sin entreno que el factor
 * del día ya cuenta en esos minutos (NE3 · sin doble conteo). Con factor 1 (disponibilidad energética) no se descuenta nada.
 */
export function sessionNetKcal(s: SessionEnergyInput, p: { weightKg: number | null; age: number | null; sex: SexKey | null; bmrKcal: number | null; neatFactor?: number }): SessionEnergy {
  const base = { id: s.id, title: s.title, planned: s.status === "PLANNED" };
  const min = s.durationSec && s.durationSec > 0 ? s.durationSec / 60 : null;
  const net = (active: number, source: SessionEnergy["source"]): SessionEnergy => {
    const extra = (p.neatFactor ?? 1) - 1;
    let neatPart = 0;
    let warning: string | null = null;
    if (extra > 0) {
      if (min == null || p.bmrKcal == null) warning = `Sin ${min == null ? "duración" : "basal"}: no se descuenta la actividad diaria de esos minutos.`;
      else neatPart = extra * (p.bmrKcal / 1440) * min;
    }
    return { ...base, kcal: Math.max(0, Math.round(active - neatPart)), source, warning };
  };
  if (s.kcal != null && s.kcal > 0 && s.status === "COMPLETED") return net(s.kcal, s.kcalFrom);
  if (min == null) return { ...base, kcal: 0, source: "none", warning: "Sin duración: no se puede estimar." };
  const w = p.weightKg;
  if (w == null) return { ...base, kcal: 0, source: "none", warning: "Falta tu peso para estimar la sesión." };
  if (s.status === "COMPLETED" && s.hrAvg != null && s.hrAvg >= 90 && s.hrAvg <= 190 && p.age != null && p.sex != null) {
    const gross = keytelKcalPerMin(s.hrAvg, w, p.age, p.sex) * min;
    const rest = ((p.bmrKcal ?? w * 24) / 1440) * min;
    return net(gross - rest, "hr");
  }
  return net((sessionMet(s) - 1) * w * (min / 60), "met");
}

/** Las hechas sustituyen a las planificadas del mismo día; sin hechas cuentan las planificadas. */
export function pickDaySessions(list: SessionEnergy[]): SessionEnergy[] {
  const done = list.filter((s) => !s.planned);
  return done.length ? done : list;
}

// ---------------------------------------------------------------- desplazamientos (NE3)

export type CommuteMode = "bike" | "car";
export type CommuteModel = { bikeFactor: number; carFactor: number; byWeekday: Partial<Record<string, CommuteMode>>; byDate: Record<string, CommuteMode | "base"> };

/**
 * NE3 · factor de actividad del día: la excepción de esa fecha manda sobre el día de la semana, y este sobre el factor
 * general. «Bici» o «coche» cambian solo la actividad sin entreno (NEAT), nunca suman como sesión.
 */
export function neatFactorFor(model: { neatFactor: number; commute?: CommuteModel }, isoDay: string, weekday: number): { factor: number; mode: CommuteMode | "base" } {
  const c = model.commute;
  if (!c) return { factor: model.neatFactor, mode: "base" };
  const mode = c.byDate[isoDay] ?? c.byWeekday[String(weekday)] ?? "base";
  return { factor: mode === "bike" ? c.bikeFactor : mode === "car" ? c.carFactor : model.neatFactor, mode };
}

// ---------------------------------------------------------------- día

export type DayEnergy = { bmr: number; baseKcal: number; sessionsKcal: number; totalKcal: number; targetKcal: number; adjustKcal: number };

/** Gasto = basal × actividad sin entreno × calibración + sesiones netas; objetivo = gasto + ajuste de la meta (con topes). */
export function dayEnergy(i: { bmr: number; neatFactor: number; calibration: number; sessions: SessionEnergy[]; goal: EnergyGoal; age: number | null }): DayEnergy {
  const baseKcal = i.bmr * i.neatFactor * i.calibration;
  const sessionsKcal = pickDaySessions(i.sessions).reduce((a, s) => a + s.kcal, 0);
  const total = baseKcal + sessionsKcal;
  const adjust = goalOffset(i.goal, i.age);
  return { bmr: i.bmr, baseKcal: Math.round(baseKcal), sessionsKcal: Math.round(sessionsKcal), totalKcal: Math.round(total), targetKcal: Math.round((total + adjust) / 10) * 10, adjustKcal: adjust };
}

// ---------------------------------------------------------------- calibración

export const CALIBRATION_MIN = 0.85;
export const CALIBRATION_MAX = 1.15;
export const CALIBRATION_STEP = 0.05;

export type CalibrationDraft = { status: "none"; reason: string } | { status: "draft"; from: number; to: number; ideal: number; capped: boolean };

/**
 * Factor ideal = (gasto observado − sesiones medias) / base media con factor 1. Se acota a 0,85–1,15 y se
 * mueve como mucho ±0,05 por semana. `observedKcal` solo existe con la estimación «ok» (peso + comida).
 */
export function calibrationDraft(i: { observedKcal: number | null; avgBaseAt1: number; avgSessionsKcal: number; current: number }): CalibrationDraft {
  if (i.observedKcal == null) return { status: "none", reason: "Aún calibrando: hacen falta 3 semanas de peso y comida para ajustar el cálculo." };
  if (!(i.avgBaseAt1 > 0)) return { status: "none", reason: "Falta el basal para calibrar." };
  const ideal = Math.min(CALIBRATION_MAX, Math.max(CALIBRATION_MIN, (i.observedKcal - i.avgSessionsKcal) / i.avgBaseAt1));
  const step = Math.max(-CALIBRATION_STEP, Math.min(CALIBRATION_STEP, ideal - i.current));
  const to = Math.round((i.current + step) * 100) / 100;
  if (Math.abs(to - i.current) < 0.01) return { status: "none", reason: "Tu cálculo ya encaja con lo que se observa: no hace falta cambiarlo." };
  return { status: "draft", from: i.current, to, ideal: Math.round(ideal * 100) / 100, capped: Math.abs(ideal - to) > 0.005 };
}

// ---------------------------------------------------------------- macros

export type MacroMode = "rules" | "percent" | "gkg" | "plan";
export type MacroPct = { proteinPct: number; carbsPct: number; fatPct: number };
export type MacroGkg = { proteinGKg: number; carbsGKg: Record<SessionKind, number> };
export const DEFAULT_MACRO_PCT: MacroPct = { proteinPct: 20, carbsPct: 50, fatPct: 30 };
export const DEFAULT_MACRO_GKG: MacroGkg = { proteinGKg: 1.8, carbsGKg: { rest: 3, easy: 5, strength: 5, high: 7, long: 8 } };
export const MIN_FAT_PCT = 20;

export type DayMacros = { kcal: number; proteinG: number; carbsG: number; fatG: number; warnings: string[] };

/** Reparto del día. `percent`: % de las kcal del día. `gkg`: proteína e hidratos por kg, grasa el resto (mín. 20 %). */
export function dayMacros(i: { mode: "percent" | "gkg"; kcal: number; weightKg: number | null; kind: SessionKind; pct: MacroPct; gkg: MacroGkg }): DayMacros {
  const kcal = Math.max(0, Math.round(i.kcal));
  const warnings: string[] = [];
  let proteinG: number;
  let carbsG: number;
  let fatG: number;
  if (i.mode === "percent") {
    proteinG = Math.round((kcal * i.pct.proteinPct) / 100 / 4);
    carbsG = Math.round((kcal * i.pct.carbsPct) / 100 / 4);
    fatG = Math.round((kcal * i.pct.fatPct) / 100 / 9);
    if (i.pct.fatPct < MIN_FAT_PCT) warnings.push("La grasa queda por debajo del 20 % de las kcal.");
    if (i.weightKg) {
      const g = proteinG / i.weightKg;
      if (g < 1.2) warnings.push(`La proteína sale a ${g.toFixed(1)} g/kg: por debajo de 1,2 g/kg.`);
      else if (g > 2.5) warnings.push(`La proteína sale a ${g.toFixed(1)} g/kg: por encima de 2,5 g/kg.`);
    }
  } else {
    if (!i.weightKg) return { kcal, proteinG: 0, carbsG: 0, fatG: 0, warnings: ["Falta tu peso para repartir en g/kg."] };
    proteinG = Math.round(i.gkg.proteinGKg * i.weightKg);
    carbsG = Math.round(i.gkg.carbsGKg[i.kind] * i.weightKg);
    const minFatG = Math.round((kcal * MIN_FAT_PCT) / 100 / 9);
    fatG = Math.round((kcal - proteinG * 4 - carbsG * 4) / 9);
    if (fatG < minFatG) {
      fatG = minFatG;
      carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
      warnings.push("Las kcal del día no alcanzan para tus g/kg: se han recortado los hidratos para mantener la grasa mínima.");
    }
  }
  return { kcal, proteinG, carbsG, fatG, warnings };
}

export type WeekDay = { day: string; kcal: number; proteinG: number; carbsG: number; fatG: number };
export type WeekSummary = { kcal: number; proteinG: number; carbsG: number; fatG: number; pct: { protein: number; carbs: number; fat: number } };

/** Totales de la semana y reparto real de las kcal (4/4/9), sea cual sea el modo. */
export function weekSummary(days: WeekDay[]): WeekSummary {
  const t = days.reduce((a, d) => ({ kcal: a.kcal + d.kcal, proteinG: a.proteinG + d.proteinG, carbsG: a.carbsG + d.carbsG, fatG: a.fatG + d.fatG }), { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  const macroKcal = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
  const pc = (x: number) => (macroKcal > 0 ? Math.round((x / macroKcal) * 100) : 0);
  return { ...t, pct: { protein: pc(t.proteinG * 4), carbs: pc(t.carbsG * 4), fat: pc(t.fatG * 9) } };
}
