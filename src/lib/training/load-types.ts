// v3.21 · Con qué se carga un ejercicio (mismos valores que el enum `LoadType`). Puro: lo usan la ruta y el formulario.
export const LOAD_TYPES = ["BARBELL", "DUMBBELL", "KETTLEBELL", "MACHINE", "CABLE", "BODYWEIGHT", "MEDBALL", "BAND", "OTHER"] as const;
export type LoadKind = (typeof LOAD_TYPES)[number];
export const LOAD_TYPE_LABEL: Record<LoadKind, string> = {
  BARBELL: "Barra",
  DUMBBELL: "Mancuernas",
  KETTLEBELL: "Kettlebell",
  MACHINE: "Máquina",
  CABLE: "Polea",
  BODYWEIGHT: "Peso corporal",
  MEDBALL: "Balón medicinal",
  BAND: "Goma",
  OTHER: "Otro",
};
