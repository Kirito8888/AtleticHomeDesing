import { NUTRIENTS, type NutrientKey, type NutrientMap, type NutrientUnit } from "@/lib/nutrition/nutrients";

/** Unidades que se aceptan en las fuentes; cualquier otra → el constituyente se salta (nunca se adivina). */
const TO_GRAMS: Record<string, number> = { g: 1, mg: 1e-3, "µg": 1e-6, ug: 1e-6, "μg": 1e-6 };
const FROM_GRAMS: Record<NutrientUnit, number> = { g: 1, mg: 1000, "µg": 1e6 };

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Convierte un valor por 100 g de la unidad de la fuente a la del catálogo; null si la unidad no se conoce. */
export function convertUnit(value: number, from: string, to: NutrientUnit): number | null {
  const f = TO_GRAMS[from.trim().toLowerCase()];
  if (f == null) return null;
  return round3(value * f * FROM_GRAMS[to]);
}

/** Número de una celda: «12,5» o «12.5». Vacío, «-», «<0,5», «traces» o texto → null (sin datos; nunca 0). */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** Sodio ← sal / 2,5 si falta (regla de la etiqueta UE), como con OFF. */
export function fillSodium(m: NutrientMap): void {
  if (m.sodium == null && m.salt != null) m.sodium = round3((m.salt / 2.5) * 1000);
}

/** Descarta valores absurdos (más de 100 g por 100 g en g; negativos). */
export function plausible(key: NutrientKey, v: number): boolean {
  const unit = NUTRIENTS[key].unit;
  return v >= 0 && v <= 100 * FROM_GRAMS[unit];
}
