// AT13: sin zod, para que los componentes de cliente que lo usan no metan zod en el JS de la página.

export const METRIC_LABEL: Record<string, string> = {
  SLEEP_HOURS: "Sueño",
  HRV_SDNN: "VFC (SDNN)",
  RESTING_HR: "FC en reposo",
  BODY_WEIGHT: "Peso",
  BODY_FAT_PCT: "% de grasa (báscula)",
  LEAN_MASS: "Masa magra (báscula)",
};
export const METRIC_UNIT: Record<string, string> = { SLEEP_HOURS: "h", HRV_SDNN: "ms", RESTING_HR: "lpm", BODY_WEIGHT: "kg", BODY_FAT_PCT: "%", LEAN_MASS: "kg" };
