/**
 * v1.10 · Objetivos propios de micronutrientes (`prefs.microTargets`, claves antiguas). Desde v3.4 NC1 el catálogo completo,
 * sus referencias (EFSA, adultos) y la lectura de nutrientes viven en `nutrients.ts`; aquí queda el formulario de objetivos.
 * No son recomendaciones médicas ni personales.
 */
import { NUTRIENT_SOURCE, nutrientDef, type NutrientKey } from "./nutrients";

export const MICROS = ["ironMg", "calciumMg", "vitDUg", "b12Ug", "magnesiumMg", "sodiumMg", "potassiumMg"] as const;
export type Micro = (typeof MICROS)[number];

/** Clave del catálogo de cada objetivo antiguo. */
export const MICRO_KEY: Record<Micro, NutrientKey> = { ironMg: "iron", calciumMg: "calcium", vitDUg: "vitaminD", b12Ug: "vitaminB12", magnesiumMg: "magnesium", sodiumMg: "sodium", potassiumMg: "potassium" };

export const MICRO_INFO = Object.fromEntries(
  MICROS.map((m) => {
    const d = nutrientDef(MICRO_KEY[m]);
    return [m, { label: d.label, unit: d.unit as "mg" | "µg", ref: d.ref, kind: d.kind }];
  }),
) as Record<Micro, { label: string; unit: "mg" | "µg"; ref: { female: number; male: number }; kind: "min" | "max" }>;

export const MICRO_SOURCE = NUTRIENT_SOURCE;

/** Objetivos efectivos (claves antiguas): los de la persona o, si no los puso, los de referencia según el sexo del perfil. */
export function microTargets(custom: Partial<Record<Micro, number>> | undefined, sex: "FEMALE" | "MALE" | string | null | undefined): Record<Micro, number> {
  const k = sex === "MALE" ? "male" : "female";
  return Object.fromEntries(MICROS.map((m) => [m, custom?.[m] ?? MICRO_INFO[m].ref[k]])) as Record<Micro, number>;
}
