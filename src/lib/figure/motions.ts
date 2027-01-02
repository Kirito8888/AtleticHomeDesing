import type { MotionId } from "./rig-types";

/**
 * v3.29 F7 · Ejercicio del catálogo → movimiento del modelo. Solo si es **ese mismo** movimiento, a mano y por clave, nunca
 * por parecido del nombre: la sentadilla del modelo no lleva barra, así que no vale para la trasera; ni la flexión para la
 * inclinada. Los ejercicios propios no tienen clave y se quedan con su vídeo.
 */
export const MOTION_BY_KEY: Readonly<Record<string, MotionId>> = {
  "mk:56": "squat", // Sentadilla sin carga
  "mk:85": "chin_up", // Dominadas supinas
  "mk:198": "push_up", // Flexiones
  "mk:297": "jumping_jack", // Salto de tijera
  "mk:507": "pike_push_up", // Flexiones en pica
  "mk:567": "crunch", // Crunch
};

export const motionFor = (catalogKey: string | null): MotionId | undefined => (catalogKey ? MOTION_BY_KEY[catalogKey] : undefined);
