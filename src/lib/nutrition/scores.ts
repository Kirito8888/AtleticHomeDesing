/**
 * v3.4 NC6 · Puntuaciones deterministas de la dieta (0–100), cada una con su fórmula explicada.
 *
 * Reglas:
 * - Entrada: la media diaria por nutriente del informe (NC4: suma / días con registro) y los objetivos efectivos
 *   (propio → `microTargets` → EFSA por sexo del perfil). **Solo la dieta y el sexo del perfil**: nunca el ciclo, la
 *   salud de la mujer, el ISAK ni nada cifrado (este módulo no importa `lib/health/**`).
 * - **Sin dato = fuera del cálculo y nombrado; nunca cuenta como 0.** Con menos de `MIN_KNOWN` nutrientes con dato la
 *   puntuación es `null` («aún sin datos suficientes»).
 * - Sin absorción de calcio: OFF no trae oxalato ni fitato, así que no se estima.
 * Puro (sin BD); `lib/ai/**` no lo importa (`src/test/architecture.ts`).
 */
import { type GoalRow } from "@/lib/nutrition/nutrient-goals";
import { NUTRIENT_KEYS, type NutrientKey, nutrientDef } from "@/lib/nutrition/nutrients";
import { type Totals } from "@/lib/nutrition/report";

/** Mínimo de nutrientes con dato para dar una puntuación. */
export const MIN_KNOWN = 3;

export type ScorePart = {
  key: string;
  label: string;
  /** Valor medio del periodo (null = sin datos). */
  value: number | null;
  unit: string;
  /** Referencia legible: «≥ 16 mg», «≤ 10 % kcal», «20–35 % kcal». */
  ref: string;
  /** Subpuntuación 0–1 (null = sin datos). */
  sub: number | null;
  /** % de las tomas que traen el dato (por debajo de 100 la media es un mínimo). */
  coverage?: number;
};

export type Score = {
  id: "vitamins" | "minerals" | "fats" | "female" | "male";
  title: string;
  /** 0–100 o null («aún sin datos suficientes»). */
  value: number | null;
  known: number;
  total: number;
  parts: ScorePart[];
  missing: string[];
  formula: string[];
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Subpuntuación de un nutriente con mínimo y/o máximo: proporcional por debajo del mínimo y por encima del máximo. */
export function subScore(value: number, min: number | null, max: number | null): number {
  let s = min != null && min > 0 ? clamp01(value / min) : 1;
  if (max != null && max > 0 && value > max) s *= max / value;
  return r2(s);
}

function refText(min: number | null, max: number | null, unit: string): string {
  if (min != null && max != null) return `${num(min)}–${num(max)} ${unit}`;
  if (min != null) return `≥ ${num(min)} ${unit}`;
  return `≤ ${num(max ?? 0)} ${unit}`;
}

function finish(id: Score["id"], title: string, parts: ScorePart[], formula: string[]): Score {
  const known = parts.filter((p) => p.sub != null);
  const value = known.length >= MIN_KNOWN ? Math.round((known.reduce((a, p) => a + (p.sub ?? 0), 0) / known.length) * 100) : null;
  return { id, title, value, known: known.length, total: parts.length, parts, missing: parts.filter((p) => p.sub == null).map((p) => p.label), formula };
}

const COVERAGE_FORMULA = [
  "Para cada nutriente con objetivo: media diaria ÷ mínimo, con tope en 1 (pasarte de uno no compensa que te falte otro).",
  "Si pasas del máximo (UL de la EFSA o el tuyo), esa parte se multiplica por máximo ÷ media. Si solo hay máximo (sodio): 1 si no lo pasas.",
  "Puntuación = media de esas partes × 100. Los nutrientes sin datos no cuentan (ni como 0) y se nombran abajo.",
];

/** Cobertura de una lista de nutrientes frente a sus objetivos (vitaminas, minerales o salud por sexo). */
export function coverageScore(id: Score["id"], title: string, keys: NutrientKey[], rows: GoalRow[], extra: string[] = []): Score {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const parts: ScorePart[] = [];
  for (const k of keys) {
    const r = byKey.get(k);
    if (!r || (r.min == null && r.max == null)) continue;
    parts.push({
      key: k,
      label: r.label,
      value: r.avg,
      unit: r.unit,
      ref: refText(r.min, r.max, r.unit),
      sub: r.avg == null ? null : subScore(r.avg, r.min, r.max),
      coverage: r.coverage,
    });
  }
  return finish(id, title, parts, [...COVERAGE_FORMULA, ...extra]);
}

const groupKeys = (group: "vitamins" | "minerals") => NUTRIENT_KEYS.filter((k) => nutrientDef(k).group === group);

export const CALCIUM_NOTE = "No se estima la absorción del calcio: los datos de los alimentos no traen oxalato ni fitato, que la cambian.";

export function vitaminScore(rows: GoalRow[]): Score {
  return coverageScore("vitamins", "Vitaminas", groupKeys("vitamins"), rows);
}

export function mineralScore(rows: GoalRow[]): Score {
  return coverageScore("minerals", "Minerales", groupKeys("minerals"), rows, [CALCIUM_NOTE]);
}

/**
 * Referencias fijas de calidad de la grasa (no son umbrales personales): EFSA (2010, grasas) y OMS.
 * Porcentajes sobre las kcal medias del periodo (1 g de grasa = 9 kcal).
 */
export const FAT_REFS = {
  totalPct: { min: 20, max: 35 },
  saturatedPct: { max: 10 },
  transPct: { max: 1 },
  alaPct: { min: 0.5 },
  linoleicPct: { min: 4 },
  epaDhaMg: { min: 250 },
} as const;

/** Calidad de la grasa: reparto sobre las kcal y omega 3 de cadena larga. Sin kcal medias no hay puntuación. */
export function fatScore(rows: GoalRow[], avg: Totals | null): Score {
  const byKey = new Map(rows.map((r) => [r.key, r.avg]));
  const kcal = avg?.kcal ?? 0;
  const pct = (g: number | null | undefined) => (g == null || kcal <= 0 ? null : (g * 9 * 100) / kcal);
  const part = (key: string, label: string, value: number | null, unit: string, min: number | null, max: number | null): ScorePart => ({
    key,
    label,
    value: value == null ? null : Math.round(value * 10) / 10,
    unit,
    ref: refText(min, max, unit),
    sub: value == null ? null : subScore(value, min, max),
  });
  const epa = byKey.get("epa");
  const dha = byKey.get("dha");
  const epaDha = epa == null && dha == null ? null : ((epa ?? 0) + (dha ?? 0)) * 1000;
  const parts = [
    part("total", "Grasa total", pct(avg?.fatG), "% kcal", FAT_REFS.totalPct.min, FAT_REFS.totalPct.max),
    part("saturatedFat", "Grasas saturadas", pct(byKey.get("saturatedFat")), "% kcal", null, FAT_REFS.saturatedPct.max),
    part("transFat", "Grasas trans", pct(byKey.get("transFat")), "% kcal", null, FAT_REFS.transPct.max),
    part("ala", "Omega 3 vegetal (ALA)", pct(byKey.get("ala")), "% kcal", FAT_REFS.alaPct.min, null),
    part("linoleic", "Ácido linoleico (omega 6)", pct(byKey.get("linoleic")), "% kcal", FAT_REFS.linoleicPct.min, null),
    part("epaDha", "EPA + DHA (omega 3 marino)", epaDha, "mg", FAT_REFS.epaDhaMg.min, null),
  ];
  return finish("fats", "Grasas", parts, [
    "Cada parte se compara con una referencia fija de la EFSA y la OMS (no es un objetivo personal); los % son sobre tus kcal medias (1 g de grasa = 9 kcal).",
    "Mínimo: valor ÷ mínimo con tope en 1. Máximo: 1 si no lo pasas; si lo pasas, máximo ÷ valor.",
    "Puntuación = media de las partes con dato × 100. El colesterol no entra: la EFSA no le fija un límite.",
    "EPA + DHA suma lo que haya de cualquiera de los dos; si ninguna toma trae ninguno, es «sin datos».",
  ]);
}

/** Nutrientes de la puntuación de salud según el sexo del perfil (solo dieta). */
export const SEX_KEYS: Record<"female" | "male", NutrientKey[]> = {
  female: ["iron", "folate", "calcium", "vitaminD", "iodine", "vitaminB12"],
  male: ["zinc", "selenium", "magnesium", "potassium", "vitaminD", "sodium"],
};

/** Salud femenina (también sin sexo u «otro», como los objetivos de NC4) o masculina, solo con la dieta. */
export function sexScore(rows: GoalRow[], sex: string | null | undefined): Score {
  const male = sex === "MALE";
  const extra = [
    male
      ? "Nutrientes: zinc, selenio, magnesio, potasio, vitamina D y sodio (que no se pase), con tus objetivos."
      : "Nutrientes: hierro, folato, calcio, vitamina D, yodo y vitamina B12, con tus objetivos.",
    "Solo usa lo que comes y el sexo de tu perfil: nunca el ciclo ni otros datos de salud.",
  ];
  if (!male) extra.push(CALCIUM_NOTE);
  return coverageScore(male ? "male" : "female", male ? "Salud masculina (dieta)" : "Salud femenina (dieta)", SEX_KEYS[male ? "male" : "female"], rows, extra);
}

export function allScores(rows: GoalRow[], avg: Totals | null, sex: string | null | undefined): Score[] {
  return [vitaminScore(rows), mineralScore(rows), fatScore(rows, avg), sexScore(rows, sex)];
}
