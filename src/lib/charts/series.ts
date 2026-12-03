/**
 * v3.4 NC5 · Catálogo de paneles de «Gráficos». Puro y sin salud cifrada (solo ids y nombres).
 * Un panel = una magnitud/unidad (nunca doble eje); cada panel lleva ≤ 3 series con color fijo por rol.
 * `prefs.chartSeries` guarda ids como texto: aquí se sanean (los desconocidos se descartan), como `nutrient-goals`.
 * `lib/ai/**` no importa nada de `lib/charts` (`architecture.ts`).
 */
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { NUTRIENT_KEYS, type NutrientKey, nutrientDef } from "@/lib/nutrition/nutrients";

export const CHART_RANGES = [7, 30, 90, 180, 365] as const;
export type ChartRange = (typeof CHART_RANGES)[number];
export const DEFAULT_RANGE: ChartRange = 30;
export const DEFAULT_SERIES = ["macros", "weight", "sleep"] as const;
export const MAX_RANGE_DAYS = 366;
export const MAX_SELECTED = 24;

export type PanelGroup = "nutrition" | "body" | "recovery";

export type FixedPanel = { id: string; label: string; group: PanelGroup; /** Incluye una serie cifrada (ISAK): solo la dueña la ve. */ encrypted?: boolean };

export const FIXED_PANELS: FixedPanel[] = [
  { id: "macros", label: "Macros (proteínas, hidratos netos, grasas)", group: "nutrition" },
  { id: "kcal", label: "Calorías", group: "nutrition" },
  { id: "weight", label: "Peso", group: "body" },
  { id: "bodyFat", label: "% de grasa (báscula, a mano e ISAK)", group: "body", encrypted: true },
  { id: "leanMass", label: "Masa magra (báscula, a mano e ISAK)", group: "body", encrypted: true },
  { id: "sleep", label: "Sueño", group: "recovery" },
  { id: "hrvRmssd", label: "VFC (rMSSD)", group: "recovery" },
  { id: "hrvSdnn", label: "VFC de Apple (SDNN)", group: "recovery" },
  { id: "restingHr", label: "FC en reposo", group: "recovery" },
  { id: "steps", label: "Pasos (Apple Salud)", group: "recovery" },
  { id: "hr", label: "FC del día (media, mín. y máx.)", group: "recovery" },
  { id: "temp", label: "Temperatura corporal", group: "recovery" },
  { id: "respRate", label: "Frecuencia respiratoria", group: "recovery" },
  { id: "spo2", label: "SpO2 (media)", group: "recovery" },
  { id: "glucose", label: "Glucosa (media, mín. y máx.)", group: "recovery" },
  { id: "appleEnergy", label: "Energía de Apple Salud (activa y basal)", group: "recovery" },
  { id: "readiness", label: "Readiness", group: "recovery" },
  { id: "wellness", label: "Fatiga, estrés y ánimo", group: "recovery" },
];

const FIXED_IDS = FIXED_PANELS.map((p) => p.id);
const NUTRIENT_PREFIX = "n:";
const BIO_PREFIX = "bio:";

/** NC9 · Panel de un marcador propio (cifrado). El id no lleva datos de salud: solo el id del marcador. */
export const biomarkerPanelId = (defId: string) => `${BIO_PREFIX}${defId}`;
export const panelBiomarker = (id: string): string | null => (id.startsWith(BIO_PREFIX) && /^[a-zA-Z0-9_-]{1,40}$/.test(id.slice(BIO_PREFIX.length)) ? id.slice(BIO_PREFIX.length) : null);

export const nutrientPanelId = (k: NutrientKey) => `${NUTRIENT_PREFIX}${k}`;
export const panelNutrient = (id: string): NutrientKey | null => {
  if (!id.startsWith(NUTRIENT_PREFIX)) return null;
  const k = id.slice(NUTRIENT_PREFIX.length);
  return (NUTRIENT_KEYS as string[]).includes(k) ? (k as NutrientKey) : null;
};

/** Orden canónico de los paneles: fijos del catálogo y luego nutrientes en el orden del catálogo de nutrientes. */
const ORDER = [...FIXED_IDS, ...NUTRIENT_KEYS.map(nutrientPanelId)];

export function panelLabel(id: string): string {
  const fixed = FIXED_PANELS.find((p) => p.id === id);
  if (fixed) return fixed.label;
  const k = panelNutrient(id);
  return k ? nutrientDef(k).label : id;
}

/** Selección guardada → ids válidos, sin repetir, en orden del catálogo (no en el de la selección: el orden no cambia con los clics). */
export function sanitizeSelection(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const want = new Set(raw.filter((x): x is string => typeof x === "string"));
  const bios = [...want].filter((id) => panelBiomarker(id) !== null).sort();
  return [...ORDER.filter((id) => want.has(id)), ...bios].slice(0, MAX_SELECTED);
}

export function sanitizeRange(raw: unknown): ChartRange {
  const n = Number(raw);
  return (CHART_RANGES as readonly number[]).includes(n) ? (n as ChartRange) : DEFAULT_RANGE;
}

/** Rango válido: ISO, `from ≤ to`, sin pasar de `today` y como mucho `MAX_RANGE_DAYS` (se recorta por el principio). */
export function chartRange(fromRaw: string | undefined, toRaw: string | undefined, today: string, presetDays: number): { from: string; to: string; custom: boolean } {
  const ok = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null);
  const f = ok(fromRaw);
  const t = ok(toRaw);
  const custom = !!(f || t);
  let to = t ?? today;
  if (to > today) to = today;
  let from = f ?? toIsoDay(addDays(dateOnly(to), -(presetDays - 1)));
  if (from > to) [from, to] = [to, from];
  const min = toIsoDay(addDays(dateOnly(to), -(MAX_RANGE_DAYS - 1)));
  if (from < min) from = min;
  return { from, to, custom };
}
