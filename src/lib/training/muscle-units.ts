// v3.29 F4 · Músculos con más detalle que nuestros grupos (`MuscleGroup`): los del catálogo. Puro.
import { MUSCLE_LABEL, type Muscle } from "./weekly-sets";

export const MUSCLE_UNITS = ["CHEST", "LATS", "TRAPS", "LOWER_BACK", "SHOULDERS", "BICEPS", "TRICEPS", "FOREARMS", "CORE", "QUADS", "HAMSTRINGS", "GLUTES", "ADDUCTORS", "CALVES", "TIBIALIS", "NECK"] as const;
export type MuscleUnit = (typeof MUSCLE_UNITS)[number];

export const MUSCLE_UNIT_LABEL: Record<MuscleUnit, string> = {
  CHEST: "Pecho",
  LATS: "Dorsales",
  TRAPS: "Trapecio",
  LOWER_BACK: "Zona lumbar",
  SHOULDERS: "Hombros",
  BICEPS: "Bíceps",
  TRICEPS: "Tríceps",
  FOREARMS: "Antebrazos",
  CORE: "Core",
  QUADS: "Cuádriceps",
  HAMSTRINGS: "Isquios",
  GLUTES: "Glúteos",
  ADDUCTORS: "Aductores",
  CALVES: "Gemelos",
  TIBIALIS: "Tibial anterior",
  NECK: "Cuello",
};

/** Grupo en el que cuenta. Aductores, tibial y cuello no tienen grupo: se ven en la figura y no se suman a otro. */
export function unitGroup(u: MuscleUnit): Exclude<Muscle, "FULL_BODY"> | null {
  if (u === "LATS" || u === "TRAPS" || u === "LOWER_BACK") return "BACK";
  return u === "ADDUCTORS" || u === "TIBIALIS" || u === "NECK" ? null : u;
}

/** Grupo nuestro o músculo del catálogo. */
export type MuscleKey = Muscle | MuscleUnit;
export const muscleKeyLabel = (m: MuscleKey) => (m in MUSCLE_LABEL ? MUSCLE_LABEL[m as Muscle] : MUSCLE_UNIT_LABEL[m as MuscleUnit]);

/** Músculos sueltos de una clave: «Espalda» son tres; «Cuerpo entero», todos los que tienen grupo. */
export function unitsOf(m: MuscleKey): MuscleUnit[] {
  if (m === "FULL_BODY") return MUSCLE_UNITS.filter((u) => unitGroup(u) !== null);
  return m === "BACK" ? MUSCLE_UNITS.filter((u) => unitGroup(u) === "BACK") : [m];
}
export const isUnit = (m: string): m is MuscleUnit => (MUSCLE_UNITS as readonly string[]).includes(m);
