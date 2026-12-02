/**
 * v3.4 NC6 · Sugerencias para cubrir lo que falta hoy. Determinista y de solo lectura: nada se escribe en el diario.
 * Un nutriente solo se sugiere si hoy hay algún dato de él (sin dato ≠ 0) y está por debajo de su mínimo.
 * Primero alimentos recientes de la usuaria (con su cantidad habitual); después, alimentos ricos del catálogo.
 * Puro; `lib/ai/**` no lo importa (`src/test/architecture.ts`).
 */
import { type GoalRow } from "@/lib/nutrition/nutrient-goals";
import { type NutrientKey, type NutrientMap, type NutrientUnit } from "@/lib/nutrition/nutrients";

export type Gap = { key: NutrientKey; label: string; unit: NutrientUnit; eaten: number; min: number; missing: number };

export type Candidate = {
  foodId: string;
  name: string;
  /** Nutrientes por 100 g (clave ausente = sin datos). */
  per100: NutrientMap;
  /** Gramos de una ración: la cantidad habitual (recientes) o la ración del envase (catálogo). */
  grams: number;
  origin: "recent" | "catalog";
};

export type Suggestion = {
  foodId: string;
  name: string;
  origin: Candidate["origin"];
  grams: number;
  amount: number;
  /** % de lo que falta que cubre esa cantidad (tope 100). */
  coversPct: number;
};

export const MAX_GAPS = 3;
export const PER_GAP = 3;

/** Nutrientes con mínimo y dato hoy por debajo de él, de mayor a menor falta relativa. */
export function todayGaps(rows: GoalRow[]): { gaps: Gap[]; noDataToday: string[] } {
  const gaps: Gap[] = [];
  const noDataToday: string[] = [];
  for (const r of rows) {
    if (r.min == null || r.min <= 0) continue;
    if (r.avg == null) {
      noDataToday.push(r.label);
      continue;
    }
    if (r.avg < r.min) gaps.push({ key: r.key, label: r.label, unit: r.unit, eaten: r.avg, min: r.min, missing: Math.round((r.min - r.avg) * 1000) / 1000 });
  }
  gaps.sort((a, b) => b.missing / b.min - a.missing / a.min || a.label.localeCompare(b.label));
  return { gaps: gaps.slice(0, MAX_GAPS), noDataToday };
}

/** Candidatos que aportan algo del nutriente: los recientes primero (por lo que cubren) y luego los del catálogo. */
export function suggestFor(gap: Gap, candidates: Candidate[], limit = PER_GAP): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const v = c.per100[gap.key];
    if (v == null || v <= 0 || c.grams <= 0 || seen.has(c.foodId)) continue;
    seen.add(c.foodId);
    const amount = (v * c.grams) / 100;
    out.push({ foodId: c.foodId, name: c.name, origin: c.origin, grams: Math.round(c.grams), amount: Math.round(amount * 10) / 10, coversPct: Math.min(100, Math.round((amount / gap.missing) * 100)) });
  }
  out.sort((a, b) => Number(a.origin === "catalog") - Number(b.origin === "catalog") || b.coversPct - a.coversPct || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}
