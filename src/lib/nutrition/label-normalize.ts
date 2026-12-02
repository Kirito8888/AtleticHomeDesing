import { NUTRIENTS, sanitizeNutrients, type NutrientKey, type NutrientMap } from "@/lib/nutrition/nutrients";

/** v3.4 NC3 · Normalización pura de lo que la IA lee de una etiqueta (sin servidor, testeable). */
export type LabelRaw = {
  name?: string | null;
  brand?: string | null;
  basis: "100g" | "serving";
  servingG?: number | null;
  kcal?: number | null;
  kJ?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  carbsIncludeFiber?: boolean | null;
  nutrients?: Record<string, number> | NutrientMap;
};

export type LabelDraft = {
  name: string | null;
  brand: string | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  nutrients: NutrientMap;
  labelIncludesFiber: boolean;
  warnings: string[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const KJ_PER_KCAL = 4.184;
/** Tope físico por 100 g según la unidad (un valor mayor es un error de lectura). */
const MAX_BY_UNIT = { g: 100, mg: 100_000, µg: 1_000_000 } as const;

export function normalizeLabel(raw: LabelRaw): LabelDraft {
  const warnings: string[] = [];
  let factor = 1;
  if (raw.basis === "serving") {
    if (raw.servingG && raw.servingG > 0) {
      factor = 100 / raw.servingG;
      warnings.push(`La tabla era por ración (${r2(raw.servingG)} g): convertida a 100 g.`);
    } else {
      warnings.push("La tabla era por ración y no se leyó su peso: los valores NO están convertidos a 100 g; revísalos.");
    }
  }
  const scale = (v: number | null | undefined, max: number): number | null => {
    if (v == null || !Number.isFinite(v) || v < 0) return null;
    const x = r2(v * factor);
    if (x > max) {
      warnings.push("Un valor leído era imposible por 100 g y se ha descartado.");
      return null;
    }
    return x;
  };
  let kcal = scale(raw.kcal, 1000);
  if (kcal == null && raw.kJ != null) {
    const kj = scale(raw.kJ, 4200);
    if (kj != null) {
      kcal = Math.round(kj / KJ_PER_KCAL);
      warnings.push("Energía convertida de kJ a kcal.");
    }
  }
  const nutrients: NutrientMap = {};
  for (const [k, v] of Object.entries(sanitizeNutrients(raw.nutrients ?? {})) as Array<[NutrientKey, number]>) {
    const x = scale(v, MAX_BY_UNIT[NUTRIENTS[k].unit]);
    if (x != null) nutrients[k] = x;
  }
  if (nutrients.sodium == null && nutrients.salt != null) nutrients.sodium = Math.round((nutrients.salt / 2.5) * 1000);
  const text = (s: string | null | undefined) => (s?.replace(/\s+/g, " ").trim() || null);
  return {
    name: text(raw.name),
    brand: text(raw.brand),
    kcal,
    protein: scale(raw.protein, 100),
    carbs: scale(raw.carbs, 100),
    fat: scale(raw.fat, 100),
    nutrients,
    labelIncludesFiber: raw.carbsIncludeFiber === true,
    warnings,
  };
}
