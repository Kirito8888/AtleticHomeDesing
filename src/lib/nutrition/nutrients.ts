/**
 * v3.4 NC1 · Catálogo de nutrientes (en código, sin tabla): clave, nombre, unidad, grupo, clave de OpenFoodFacts y
 * referencia general para adultos de la EFSA (Dietary Reference Values, 2015–2019: PRI o AI según el nutriente).
 *
 * Reglas:
 * - **Ausente = «sin datos», nunca 0.** Un mapa de nutrientes solo lleva las claves que trae la fuente.
 * - `FoodProduct.nutrients` (por 100 g) y `Macros.nutrients` (foto de la toma) usan estas claves y unidades.
 * - Las columnas antiguas (hierro, calcio…) se mantienen; **toda lectura pasa por `foodNutrients`/`entryNutrients`**,
 *   que combinan el JSON y las columnas.
 * - Hidratos: en la UE la etiqueta ya excluye la fibra (son netos). **Nunca se resta la fibra a datos de OFF**;
 *   solo en un alimento propio con la casilla «la etiqueta incluye la fibra» (`netCarbs`).
 * Módulo puro (lo usan también componentes de cliente). Las referencias dependen solo del sexo del perfil, no de salud cifrada.
 */
import { formatInt, formatNum } from "@/lib/format";

export type NutrientUnit = "g" | "mg" | "µg";
export type NutrientGroup = "carbs" | "fats" | "other" | "vitamins" | "minerals";

export const NUTRIENT_GROUPS: Array<{ id: NutrientGroup; label: string }> = [
  { id: "carbs", label: "Hidratos y fibra" },
  { id: "fats", label: "Grasas" },
  { id: "other", label: "Otros" },
  { id: "vitamins", label: "Vitaminas" },
  { id: "minerals", label: "Minerales" },
];

type Def = {
  label: string;
  unit: NutrientUnit;
  group: NutrientGroup;
  /** Clave de OFF (sin `_100g`). OFF da `<clave>_100g` en gramos por 100 g. */
  off?: string;
  /** Referencia diaria general para adultos (EFSA). null = no hay una cifra de referencia. */
  ref?: { female: number; male: number } | null;
  /** `min` = conviene llegar; `max` = conviene no pasarse. */
  kind?: "min" | "max";
  /**
   * v3.4 NC4 · Nivel máximo tolerable de la EFSA (UL) cuando se aplica a la ingesta total (alimentos incluidos).
   * No se pone si la EFSA solo lo fija para suplementos o una forma concreta (vitamina A preformada, magnesio, folato,
   * niacina) ni si no hay cifra (hierro).
   */
  ul?: number;
  /** Columnas antiguas: por 100 g en `FoodProduct`, de la toma en `Macros`, clave de `prefs.microTargets`. */
  legacy?: { food?: string; entry?: string; target?: string };
};

const same = (v: number) => ({ female: v, male: v });

export const NUTRIENTS = {
  // Hidratos y fibra
  sugars: { label: "Azúcares", unit: "g", group: "carbs", off: "sugars", legacy: { food: "sugarsPer100g", entry: "sugarsG" } },
  addedSugars: { label: "Azúcares añadidos", unit: "g", group: "carbs", off: "added-sugars" },
  starch: { label: "Almidón", unit: "g", group: "carbs", off: "starch" },
  polyols: { label: "Polialcoholes", unit: "g", group: "carbs", off: "polyols" },
  lactose: { label: "Lactosa", unit: "g", group: "carbs", off: "lactose" },
  fiber: { label: "Fibra", unit: "g", group: "carbs", off: "fiber", ref: same(25), kind: "min", legacy: { food: "fiberPer100g", entry: "fiberG" } },
  solubleFiber: { label: "Fibra soluble", unit: "g", group: "carbs", off: "soluble-fiber" },
  insolubleFiber: { label: "Fibra insoluble", unit: "g", group: "carbs", off: "insoluble-fiber" },
  // Grasas
  saturatedFat: { label: "Grasas saturadas", unit: "g", group: "fats", off: "saturated-fat", legacy: { food: "satFatPer100g" } },
  monounsaturatedFat: { label: "Grasas monoinsaturadas", unit: "g", group: "fats", off: "monounsaturated-fat" },
  polyunsaturatedFat: { label: "Grasas poliinsaturadas", unit: "g", group: "fats", off: "polyunsaturated-fat" },
  transFat: { label: "Grasas trans", unit: "g", group: "fats", off: "trans-fat" },
  omega3: { label: "Omega 3", unit: "g", group: "fats", off: "omega-3-fat" },
  ala: { label: "Ácido alfa-linolénico (ALA)", unit: "g", group: "fats", off: "alpha-linolenic-acid" },
  epa: { label: "EPA", unit: "g", group: "fats", off: "eicosapentaenoic-acid" },
  dha: { label: "DHA", unit: "g", group: "fats", off: "docosahexaenoic-acid" },
  omega6: { label: "Omega 6", unit: "g", group: "fats", off: "omega-6-fat" },
  linoleic: { label: "Ácido linoleico", unit: "g", group: "fats", off: "linoleic-acid" },
  cholesterol: { label: "Colesterol", unit: "mg", group: "fats", off: "cholesterol" },
  // Otros
  salt: { label: "Sal", unit: "g", group: "other", off: "salt", legacy: { food: "saltPer100g" } },
  caffeine: { label: "Cafeína", unit: "mg", group: "other", off: "caffeine" },
  taurine: { label: "Taurina", unit: "mg", group: "other", off: "taurine" },
  // Vitaminas
  vitaminA: { label: "Vitamina A", unit: "µg", group: "vitamins", off: "vitamin-a", ref: { female: 650, male: 750 }, kind: "min" },
  betaCarotene: { label: "Betacaroteno", unit: "µg", group: "vitamins", off: "beta-carotene" },
  vitaminD: { label: "Vitamina D", unit: "µg", group: "vitamins", off: "vitamin-d", ref: same(15), kind: "min", ul: 100, legacy: { food: "vitDPer100g", entry: "vitDUg", target: "vitDUg" } },
  vitaminE: { label: "Vitamina E", unit: "mg", group: "vitamins", off: "vitamin-e", ref: { female: 11, male: 13 }, kind: "min", ul: 300 },
  vitaminK: { label: "Vitamina K", unit: "µg", group: "vitamins", off: "vitamin-k", ref: same(70), kind: "min" },
  vitaminC: { label: "Vitamina C", unit: "mg", group: "vitamins", off: "vitamin-c", ref: { female: 95, male: 110 }, kind: "min" },
  thiamin: { label: "Tiamina (B1)", unit: "mg", group: "vitamins", off: "vitamin-b1" },
  riboflavin: { label: "Riboflavina (B2)", unit: "mg", group: "vitamins", off: "vitamin-b2", ref: same(1.6), kind: "min" },
  niacin: { label: "Niacina (B3)", unit: "mg", group: "vitamins", off: "vitamin-pp" },
  pantothenicAcid: { label: "Ácido pantoténico (B5)", unit: "mg", group: "vitamins", off: "pantothenic-acid", ref: same(5), kind: "min" },
  vitaminB6: { label: "Vitamina B6", unit: "mg", group: "vitamins", off: "vitamin-b6", ref: { female: 1.6, male: 1.7 }, kind: "min", ul: 12 },
  biotin: { label: "Biotina (B8)", unit: "µg", group: "vitamins", off: "biotin", ref: same(40), kind: "min" },
  folate: { label: "Folato (B9)", unit: "µg", group: "vitamins", off: "vitamin-b9", ref: same(330), kind: "min" },
  vitaminB12: { label: "Vitamina B12", unit: "µg", group: "vitamins", off: "vitamin-b12", ref: same(4), kind: "min", legacy: { food: "b12Per100g", entry: "b12Ug", target: "b12Ug" } },
  choline: { label: "Colina", unit: "mg", group: "vitamins", off: "choline", ref: same(400), kind: "min" },
  // Minerales
  calcium: { label: "Calcio", unit: "mg", group: "minerals", off: "calcium", ref: same(950), kind: "min", ul: 2500, legacy: { food: "calciumPer100g", entry: "calciumMg", target: "calciumMg" } },
  phosphorus: { label: "Fósforo", unit: "mg", group: "minerals", off: "phosphorus", ref: same(550), kind: "min" },
  iron: { label: "Hierro", unit: "mg", group: "minerals", off: "iron", ref: { female: 16, male: 11 }, kind: "min", legacy: { food: "ironPer100g", entry: "ironMg", target: "ironMg" } },
  magnesium: { label: "Magnesio", unit: "mg", group: "minerals", off: "magnesium", ref: { female: 300, male: 350 }, kind: "min", legacy: { food: "magnesiumPer100g", entry: "magnesiumMg", target: "magnesiumMg" } },
  zinc: { label: "Zinc", unit: "mg", group: "minerals", off: "zinc", ref: { female: 8.9, male: 11.7 }, kind: "min", ul: 25 },
  copper: { label: "Cobre", unit: "mg", group: "minerals", off: "copper", ref: { female: 1.3, male: 1.6 }, kind: "min", ul: 5 },
  manganese: { label: "Manganeso", unit: "mg", group: "minerals", off: "manganese", ref: same(3), kind: "min" },
  selenium: { label: "Selenio", unit: "µg", group: "minerals", off: "selenium", ref: same(70), kind: "min", ul: 255 },
  iodine: { label: "Yodo", unit: "µg", group: "minerals", off: "iodine", ref: same(150), kind: "min", ul: 600 },
  // Sodio: ingesta «segura y adecuada» de la EFSA (2019); se vigila que no se pase
  sodium: { label: "Sodio", unit: "mg", group: "minerals", off: "sodium", ref: same(2000), kind: "max", legacy: { food: "sodiumPer100g", entry: "sodiumMg", target: "sodiumMg" } },
  potassium: { label: "Potasio", unit: "mg", group: "minerals", off: "potassium", ref: same(3500), kind: "min", legacy: { food: "potassiumPer100g", entry: "potassiumMg", target: "potassiumMg" } },
  chloride: { label: "Cloruro", unit: "mg", group: "minerals", off: "chloride" },
  fluoride: { label: "Flúor", unit: "mg", group: "minerals", off: "fluoride", ul: 7 },
  chromium: { label: "Cromo", unit: "µg", group: "minerals", off: "chromium" },
  molybdenum: { label: "Molibdeno", unit: "µg", group: "minerals", off: "molybdenum", ref: same(65), kind: "min", ul: 600 },
} as const satisfies Record<string, Def>;

export type NutrientKey = keyof typeof NUTRIENTS;
export type NutrientMap = Partial<Record<NutrientKey, number>>;
export const NUTRIENT_KEYS = Object.keys(NUTRIENTS) as NutrientKey[];
export const nutrientDef = (k: NutrientKey): Def => NUTRIENTS[k];

/** Siempre visibles en la vista de micros (con «sin datos» si faltan): los que Atlenza ya seguía. */
export const CORE_NUTRIENTS: NutrientKey[] = ["sugars", "fiber", "iron", "calcium", "vitaminD", "vitaminB12", "magnesium", "sodium", "potassium"];

export const NUTRIENT_SOURCE = "EFSA, Dietary Reference Values for nutrients (2015–2019)";

const FACTOR: Record<NutrientUnit, number> = { g: 1, mg: 1000, "µg": 1e6 };

/** Redondeo sin ruido de coma flotante (3 cifras decimales). */
const round = (n: number) => Math.round(n * 1000) / 1000;

function finite(v: unknown): number | null {
  const n = typeof v === "string" ? Number.parseFloat(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * Nutrientes por 100 g desde los `nutriments` de OFF (que vienen en gramos). Solo las claves que trae; descarta negativos
 * y absurdos (más de 100 g por 100 g). Si falta el sodio pero viene la sal, sodio = sal / 2,5 (regla de la etiqueta UE).
 */
export function nutrientsFromOff(nutriments: Record<string, unknown> | null | undefined): NutrientMap {
  const out: NutrientMap = {};
  if (!nutriments) return out;
  for (const k of NUTRIENT_KEYS) {
    const def = nutrientDef(k);
    if (!def.off) continue;
    const g = finite(nutriments[`${def.off}_100g`]);
    if (g == null || g < 0 || g > 100) continue;
    out[k] = round(g * FACTOR[def.unit]);
  }
  if (out.sodium == null && out.salt != null) out.sodium = round((out.salt / 2.5) * 1000);
  return out;
}

/** Valida un JSON guardado: solo claves del catálogo y números finitos ≥ 0 (lo demás se ignora). */
export function sanitizeNutrients(v: unknown): NutrientMap {
  const out: NutrientMap = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!(k in NUTRIENTS)) continue;
    const n = finite(raw);
    if (n != null && n >= 0) out[k as NutrientKey] = n;
  }
  return out;
}

type Row = { nutrients?: unknown } & { [k: string]: unknown };

function read(row: Row, where: "food" | "entry"): NutrientMap {
  const out = sanitizeNutrients(row.nutrients);
  for (const k of NUTRIENT_KEYS) {
    if (out[k] != null) continue;
    const col = (nutrientDef(k).legacy as Def["legacy"])?.[where];
    const v = col ? finite(row[col]) : null;
    if (v != null && v >= 0) out[k] = v;
  }
  return out;
}

/** **Ayudante único de lectura** de un alimento: nutrientes por 100 g (JSON + columnas antiguas). */
export const foodNutrients = (food: Row): NutrientMap => read(food, "food");

/** **Ayudante único de lectura** de una toma: nutrientes de la cantidad comida (foto + columnas antiguas). */
export const entryNutrients = (entry: Row): NutrientMap => read(entry, "entry");

/** Nutrientes de `quantityG` gramos a partir de los de 100 g (solo los que hay). */
export function scaleNutrients(per100: NutrientMap, quantityG: number): NutrientMap {
  const out: NutrientMap = {};
  for (const [k, v] of Object.entries(per100) as Array<[NutrientKey, number]>) out[k] = round((v * quantityG) / 100);
  return out;
}

/** Columnas antiguas de una toma rellenadas desde un mapa (null si falta: nunca 0). */
export function legacyEntryColumns(m: NutrientMap) {
  return {
    fiberG: m.fiber ?? null,
    sugarsG: m.sugars ?? null,
    ironMg: m.iron ?? null,
    calciumMg: m.calcium ?? null,
    vitDUg: m.vitaminD ?? null,
    b12Ug: m.vitaminB12 ?? null,
    magnesiumMg: m.magnesium ?? null,
    sodiumMg: m.sodium ?? null,
    potassiumMg: m.potassium ?? null,
  };
}

/**
 * Hidratos netos. En la UE la etiqueta ya los da sin fibra: se dejan tal cual. Solo si la etiqueta los incluye (p. ej. de
 * EE. UU., casilla en un alimento propio) se resta la fibra conocida; sin fibra no se resta nada.
 */
export function netCarbs(carbs: number, fiber: number | null | undefined, labelIncludesFiber = false): number {
  if (!labelIncludesFiber || fiber == null) return carbs;
  return Math.max(0, round(carbs - fiber));
}

/** Formato corto de una cantidad con su unidad (coma decimal). */
export function formatNutrient(v: number, unit: NutrientUnit): string {
  return `${v >= 100 ? formatInt(v) : formatNum(v, v >= 10 ? 1 : 2)} ${unit}`;
}

/** Referencias generales según el sexo del perfil, con los objetivos propios (antiguos, `prefs.microTargets`) por encima. */
export function nutrientTargets(custom: Partial<Record<string, number>> | undefined, sex: string | null | undefined): NutrientMap {
  const s = sex === "MALE" ? "male" : "female";
  const out: NutrientMap = {};
  for (const k of NUTRIENT_KEYS) {
    const def = nutrientDef(k);
    const own = def.legacy?.target ? custom?.[def.legacy.target] : undefined;
    const v = own ?? def.ref?.[s];
    if (v != null) out[k] = v;
  }
  return out;
}

export type NutrientRow = {
  key: NutrientKey;
  label: string;
  unit: NutrientUnit;
  group: NutrientGroup;
  kind: "min" | "max" | null;
  /** Media diaria; null = ninguna toma trae el dato («sin datos», nunca 0). */
  avg: number | null;
  target: number | null;
  pct: number | null;
  /** % de las tomas que traen el dato. */
  coverage: number;
};

/**
 * Media diaria (por días con algo anotado) de cada nutriente del catálogo, con qué parte de lo anotado trae el dato.
 * Un nutriente que no trae ninguna toma sale con `avg: null`.
 */
export function nutrientSummary(entries: Array<{ date: Date | string; nutrients: NutrientMap }>, targets: NutrientMap): NutrientRow[] {
  const days = new Set(entries.map((e) => (e.date instanceof Date ? e.date.toISOString().slice(0, 10) : String(e.date)))).size || 1;
  return NUTRIENT_KEYS.map((k) => {
    const def = nutrientDef(k);
    const known = entries.filter((e) => e.nutrients[k] != null);
    const avg = known.length ? Math.round((known.reduce((a, e) => a + (e.nutrients[k] ?? 0), 0) / days) * 10) / 10 : null;
    const target = targets[k] ?? null;
    return {
      key: k,
      label: def.label,
      unit: def.unit,
      group: def.group,
      kind: def.kind ?? null,
      avg,
      target,
      pct: avg != null && target ? Math.round((avg / target) * 100) : null,
      coverage: entries.length ? Math.round((known.length / entries.length) * 100) : 0,
    };
  });
}
