/**
 * NC11 · Lo ÚNICO que puede ver la IA local del asesor: agregados de dieta con lista blanca explícita.
 * Nunca: objetivos de kcal/macros, EA, peso, ISAK, ciclo, recuperación, biometría, ayuno, recurrentes ni series de Apple salvo pasos.
 * Puro. Sin imports de salud: recibe tipos estructurales.
 */
import type { Tip } from "./advisor-rules";
import type { WeekStat } from "./trends";

export type FactsReport = {
  from: string;
  to: string;
  days: number;
  logged: string[];
  avg: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  rows: Array<{ key: string; label: string; unit: string; avg: number | null; status: string }>;
};

export type AiFacts = {
  rango: { desde: string; hasta: string; dias: number; diasConRegistro: number };
  media: { kcal: number; proteinasG: number; hidratosG: number; grasasG: number } | null;
  nutrientes: Array<{ nombre: string; unidad: string; media: number; estado: "bajo" | "en rango" | "alto" | "sin objetivo" }>;
  consejos: string[];
  pasosMediosPorDia: number | null;
};

const STATUS: Record<string, AiFacts["nutrientes"][number]["estado"]> = { low: "bajo", ok: "en rango", high: "alto" };
/** Nutrientes que entran (los demás se quedan fuera aunque tengan dato). */
export const FACT_KEYS = ["fiber", "sugars", "saturatedFat", "sodium", "iron", "calcium", "potassium", "magnesium", "vitaminD", "vitaminB12"] as const;

export function aiFacts(r: FactsReport, tips: Tip[], steps: { avgPerDay: number } | null): AiFacts {
  return {
    rango: { desde: r.from, hasta: r.to, dias: r.days, diasConRegistro: r.logged.length },
    media: r.avg ? { kcal: r.avg.kcal, proteinasG: r.avg.proteinG, hidratosG: r.avg.carbsG, grasasG: r.avg.fatG } : null,
    nutrientes: r.rows
      .filter((x) => (FACT_KEYS as readonly string[]).includes(x.key) && x.avg != null)
      .map((x) => ({ nombre: x.label, unidad: x.unit, media: x.avg as number, estado: STATUS[x.status] ?? "sin objetivo" })),
    consejos: tips.filter((t) => t.kind !== "ea").map((t) => t.text),
    pasosMediosPorDia: steps?.avgPerDay ?? null,
  };
}

export type AiTrendFacts = {
  semanas: Array<{ semana: number; diasConRegistro: number; kcal: number | null; proteinasG: number | null; hidratosG: number | null; grasasG: number | null; fibraG: number | null; pasos: number | null }>;
  tendencia: Record<string, string>;
};

export function trendFacts(weeks: WeekStat[], direction: Record<string, string>): AiTrendFacts {
  return {
    semanas: weeks.map((w, i) => ({ semana: i + 1, diasConRegistro: w.logged, kcal: w.kcal, proteinasG: w.proteinG, hidratosG: w.carbsG, grasasG: w.fatG, fibraG: w.fiberG, pasos: w.steps })),
    tendencia: direction,
  };
}
