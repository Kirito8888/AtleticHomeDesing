/**
 * v3.4 NC4 · Objetivos diarios por nutriente (mínimo y/o máximo) para todo el catálogo de `nutrients.ts`.
 *
 * Orden de prioridad por nutriente: lo que puso la dueña (`prefs.nutrientGoals`) → el objetivo antiguo de v1.10
 * (`prefs.microTargets`, un solo número: mínimo o máximo según el nutriente) → la referencia general de la EFSA según
 * el sexo del perfil (`ref` como mínimo, o como máximo en el sodio; `ul` como máximo).
 * Módulo puro y determinista, sin IA (lo usan también componentes de cliente). Solo para la dueña: no recibe `athleteId`.
 */
import { NUTRIENT_KEYS, nutrientDef, type NutrientKey, type NutrientMap, type NutrientRow } from "./nutrients";

export type Goal = { min: number | null; max: number | null };
export type GoalSource = "own" | "efsa";
export type GoalStatus = "low" | "ok" | "high" | "none";
export type EffectiveGoal = Goal & { source: GoalSource | null };

type Sex = string | null | undefined;
const sexKey = (sex: Sex) => (sex === "MALE" ? "male" : "female");

const LIMIT = 1_000_000;
function value(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= LIMIT ? n : null;
}

/** Objetivo por defecto (EFSA, adultos) de un nutriente según el sexo del perfil (sin sexo: mujer adulta). */
export function defaultGoal(k: NutrientKey, sex: Sex): Goal {
  const def = nutrientDef(k);
  const ref = def.ref?.[sexKey(sex)] ?? null;
  const ul = def.ul ?? null;
  if (def.kind === "max") return { min: null, max: ref ?? ul };
  return { min: def.kind === "min" ? ref : null, max: ul };
}

export function defaultGoals(sex: Sex): Record<NutrientKey, Goal> {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, defaultGoal(k, sex)])) as Record<NutrientKey, Goal>;
}

/**
 * Objetivos propios válidos: solo claves del catálogo, números finitos ≥ 0, al menos un límite y `min ≤ max`.
 * Lo que no cumple se descarta entero (nunca se adivina).
 */
export function sanitizeGoals(raw: unknown): Partial<Record<NutrientKey, Goal>> {
  const out: Partial<Record<NutrientKey, Goal>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, g] of Object.entries(raw as Record<string, unknown>)) {
    if (!(NUTRIENT_KEYS as string[]).includes(k) || !g || typeof g !== "object") continue;
    const min = value((g as Goal).min);
    const max = value((g as Goal).max);
    if (min == null && max == null) continue;
    if (min != null && max != null && min > max) continue;
    out[k as NutrientKey] = { min, max };
  }
  return out;
}

/** Objetivos efectivos de todo el catálogo, con su origen (`null` = sin objetivo). */
export function effectiveGoals(custom: unknown, legacy: Partial<Record<string, number>> | undefined, sex: Sex): Record<NutrientKey, EffectiveGoal> {
  const own = sanitizeGoals(custom);
  const out = {} as Record<NutrientKey, EffectiveGoal>;
  for (const k of NUTRIENT_KEYS) {
    const def = nutrientDef(k);
    const mine = own[k];
    if (mine) {
      out[k] = { ...mine, source: "own" };
      continue;
    }
    const base = defaultGoal(k, sex);
    const old = def.legacy && "target" in def.legacy && def.legacy.target ? value(legacy?.[def.legacy.target]) : null;
    if (old != null) {
      const g = def.kind === "max" ? { min: null, max: old } : { min: old, max: base.max != null && base.max >= old ? base.max : null };
      out[k] = { ...g, source: "own" };
      continue;
    }
    out[k] = { ...base, source: base.min != null || base.max != null ? "efsa" : null };
  }
  return out;
}

/** Media frente al objetivo. Sin dato → `none` (nunca «bajo»); sin objetivo → `none`. */
export function goalStatus(avg: number | null, goal: Goal | undefined): GoalStatus {
  if (avg == null || !goal) return "none";
  if (goal.min != null && avg < goal.min) return "low";
  if (goal.max != null && avg > goal.max) return "high";
  return goal.min != null || goal.max != null ? "ok" : "none";
}

export const STATUS_LABEL: Record<GoalStatus, string> = { low: "Por debajo", ok: "En rango", high: "Por encima", none: "" };

export type GoalRow = NutrientRow & { min: number | null; max: number | null; source: GoalSource | null; status: GoalStatus };

/** Filas de `nutrientSummary` completadas con su objetivo efectivo y su estado. */
export function withGoals(rows: NutrientRow[], goals: Record<NutrientKey, EffectiveGoal>): GoalRow[] {
  return rows.map((r) => {
    const g = goals[r.key];
    const ref = g.min ?? g.max;
    return { ...r, target: ref, pct: r.avg != null && ref ? Math.round((r.avg / ref) * 100) : null, min: g.min, max: g.max, source: g.source, status: goalStatus(r.avg, g) };
  });
}

/** Objetivo «principal» por clave (mínimo o, si no hay, máximo) para quien solo necesita un número. */
export function goalTargets(goals: Record<NutrientKey, EffectiveGoal>): NutrientMap {
  const out: NutrientMap = {};
  for (const k of NUTRIENT_KEYS) {
    const v = goals[k].min ?? goals[k].max;
    if (v != null) out[k] = v;
  }
  return out;
}
