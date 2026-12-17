import type { CyclePhase } from "./cycle";

// AT13: sin zod, para que los componentes de cliente que lo usan no metan zod en el JS de la página.

export const SYMPTOMS = {
  dolor: "Dolor / calambres",
  fatiga: "Fatiga",
  migrana: "Dolor de cabeza / migraña",
  hinchazon: "Hinchazón",
  sueno: "Dormí mal",
  animo: "Ánimo bajo",
} as const;
export const CYCLE_PARTS = {
  regla: "Durante la regla",
  antes: "Los días antes de la regla",
  ovulacion: "Hacia la mitad del ciclo",
} as const;

export const PART_LABEL: Record<NonNullable<CyclePhase["part"]>, string> = {
  regla: "Regla",
  folicular: "Fase folicular",
  ovulacion: "Hacia la ovulación",
  lutea: "Fase lútea",
  antes: "Días antes de la regla",
};
