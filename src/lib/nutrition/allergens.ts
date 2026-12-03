/**
 * v3.6 NC14 · Alérgenos (puro, sin IA ni BD). Catálogo fijo de los 14 alérgenos de declaración obligatoria en la UE con su
 * etiqueta de Open Food Facts. **Un producto sin datos de alérgenos nunca es «sin alérgenos»**: se dice «sin datos».
 * Es un aviso, no un bloqueo, y siempre remite a la etiqueta.
 */

export const ALLERGEN_CATALOG = [
  { tag: "en:gluten", label: "Gluten" },
  { tag: "en:crustaceans", label: "Crustáceos" },
  { tag: "en:eggs", label: "Huevo" },
  { tag: "en:fish", label: "Pescado" },
  { tag: "en:peanuts", label: "Cacahuetes" },
  { tag: "en:soybeans", label: "Soja" },
  { tag: "en:milk", label: "Leche" },
  { tag: "en:nuts", label: "Frutos de cáscara" },
  { tag: "en:celery", label: "Apio" },
  { tag: "en:mustard", label: "Mostaza" },
  { tag: "en:sesame-seeds", label: "Sésamo" },
  { tag: "en:sulphur-dioxide-and-sulphites", label: "Sulfitos" },
  { tag: "en:lupin", label: "Altramuces" },
  { tag: "en:molluscs", label: "Moluscos" },
] as const;

export type AllergenTag = (typeof ALLERGEN_CATALOG)[number]["tag"];
const TAGS: ReadonlySet<string> = new Set(ALLERGEN_CATALOG.map((a) => a.tag));
export const isAllergenTag = (t: unknown): t is AllergenTag => typeof t === "string" && TAGS.has(t);
export const allergenLabel = (tag: string) => ALLERGEN_CATALOG.find((a) => a.tag === tag)?.label ?? tag;

export const ALLERGEN_DISCLAIMER = "Según los datos del producto (Open Food Facts o anotados por quien lo creó); revisa siempre la etiqueta.";

/** Lo que se guarda en `FoodProduct.allergens`. `known: false` = no se puede afirmar nada. */
export type FoodAllergens = { tags: AllergenTag[]; traces: AllergenTag[]; known: boolean };

const clean = (v: unknown): AllergenTag[] => {
  const out = new Set<AllergenTag>();
  if (Array.isArray(v)) for (const t of v) if (isAllergenTag(t)) out.add(t);
  return [...out];
};

/**
 * Alérgenos de un producto de OFF. `allergens_tags` vacío solo vale como «sin alérgenos» si el producto trae ingredientes
 * (`ingredients_n` > 0); si no, es desconocido. Devuelve null si OFF no mandó ninguno de los dos campos.
 */
export function allergensFromOff(p: { allergens_tags?: unknown; traces_tags?: unknown; ingredients_n?: unknown }): FoodAllergens | null {
  if (p.allergens_tags === undefined && p.traces_tags === undefined) return null;
  const tags = clean(p.allergens_tags);
  const traces = clean(p.traces_tags).filter((t) => !tags.includes(t));
  const n = typeof p.ingredients_n === "number" ? p.ingredients_n : Number.parseInt(String(p.ingredients_n ?? ""), 10);
  const known = tags.length > 0 || traces.length > 0 || (Number.isFinite(n) && n > 0);
  return { tags, traces, known };
}

/** Lee lo guardado en la BD (JSON libre) con tolerancia: cualquier cosa rara = null (sin datos). */
export function readFoodAllergens(raw: unknown): FoodAllergens | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { tags?: unknown; traces?: unknown; known?: unknown };
  const tags = clean(r.tags);
  const traces = clean(r.traces).filter((t) => !tags.includes(t));
  return { tags, traces, known: r.known === true || tags.length > 0 || traces.length > 0 };
}

/** Alimento propio: la usuaria marca «contiene» y «puede contener trazas». Siempre `known`. */
export const ownFoodAllergens = (tags: unknown, traces: unknown): FoodAllergens => {
  const t = clean(tags);
  return { tags: t, traces: clean(traces).filter((x) => !t.includes(x)), known: true };
};

export type AllergenCheck = { contains: AllergenTag[]; traces: AllergenTag[]; unknown: boolean };

/** Cruza los alérgenos de un alimento con la lista de la usuaria. `unknown` = el alimento no tiene datos (solo si hay lista). */
export function allergenCheck(profileTags: readonly string[], food: FoodAllergens | null | undefined): AllergenCheck {
  if (!profileTags.length) return { contains: [], traces: [], unknown: false };
  if (!food || !food.known) return { contains: [], traces: [], unknown: true };
  const mine = new Set(profileTags);
  return { contains: food.tags.filter((t) => mine.has(t)), traces: food.traces.filter((t) => mine.has(t)), unknown: false };
}

/** Receta o menú: unión de los ingredientes. Un ingrediente sin datos (o sin alimento enlazado) deja la receta en «sin datos». */
export function combineChecks(checks: AllergenCheck[]): AllergenCheck {
  const contains = new Set<AllergenTag>();
  const traces = new Set<AllergenTag>();
  let unknown = false;
  for (const c of checks) {
    c.contains.forEach((t) => contains.add(t));
    c.traces.forEach((t) => traces.add(t));
    if (c.unknown) unknown = true;
  }
  return { contains: [...contains], traces: [...traces].filter((t) => !contains.has(t)), unknown };
}

export const hasWarning = (c: AllergenCheck) => c.contains.length > 0 || c.traces.length > 0;

/** Frase corta para el aviso. */
export function warningText(c: AllergenCheck): string | null {
  const parts: string[] = [];
  if (c.contains.length) parts.push(`Contiene: ${c.contains.map(allergenLabel).join(", ")}`);
  if (c.traces.length) parts.push(`Puede contener trazas de: ${c.traces.map(allergenLabel).join(", ")}`);
  if (!parts.length && c.unknown) parts.push("Sin datos de alérgenos de este alimento");
  else if (c.unknown) parts.push("y faltan datos de algún ingrediente");
  return parts.length ? parts.join(". ") : null;
}

/** Perfil de la usuaria (lo que se cifra). */
export type AllergyKind = "ALLERGY" | "INTOLERANCE";
export type AllergyItem = { tag: AllergenTag; kind: AllergyKind };
export type AllergyProfileData = { items: AllergyItem[]; other: string[] };
export const MAX_ALLERGY_ITEMS = 20;
export const MAX_OTHER = 10;
export const MAX_OTHER_LEN = 60;
