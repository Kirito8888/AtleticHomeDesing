/**
 * NC10 · Energía diaria de Apple Salud (activa + basal) como CONTRASTE del modelo: nunca sustituye al gasto ni escribe `energyModel`.
 * Puro y solo para la dueña. Sin doble conteo: las kcal de las sesiones con kcal (reloj/anotadas) ya están dentro de la activa del día
 * (el reloj las mide), así que se restan; las sesiones sin kcal no se pueden restar y se nombran.
 */
export type AppleEnergyDay = {
  day: string;
  activeKcal: number | null;
  basalKcal: number | null;
  /** Σ kcal de sesiones HECHAS con kcal ese día (entran en la activa de Apple). */
  sessionKcal: number;
  /** Sesiones hechas sin kcal: no se restan, se avisa. */
  sessionsWithoutKcal: number;
};
export type AppleEnergyCompare = {
  day: string;
  total: number | null;
  /** activa + basal − sesiones con kcal: lo que gastas fuera de las sesiones según Apple. */
  outsideSessions: number | null;
  /** Factor de actividad implícito = fuera de sesiones ÷ basal de Apple. */
  impliedFactor: number | null;
  /** Factor de actividad del modelo ese día (para mirarlo al lado). */
  modelFactor: number | null;
  note: string | null;
};

export function compareAppleEnergy(d: AppleEnergyDay, modelFactor: number | null): AppleEnergyCompare {
  const hasBoth = d.activeKcal != null && d.basalKcal != null && d.basalKcal > 0;
  const total = d.activeKcal != null || d.basalKcal != null ? (d.activeKcal ?? 0) + (d.basalKcal ?? 0) : null;
  if (!hasBoth) return { day: d.day, total, outsideSessions: null, impliedFactor: null, modelFactor, note: "Falta la energía activa o la basal de Apple ese día." };
  const outside = d.activeKcal! + d.basalKcal! - d.sessionKcal;
  const factor = outside / d.basalKcal!;
  return {
    day: d.day,
    total,
    outsideSessions: Math.round(outside),
    impliedFactor: Math.round(factor * 100) / 100,
    modelFactor,
    note: d.sessionsWithoutKcal ? `${d.sessionsWithoutKcal} sesión(es) sin kcal no se han restado: el factor puede salir alto.` : null,
  };
}

/** Media del factor implícito de varios días (solo los que tienen dato; sin ninguno = null, nunca 0). */
export function averageImplied(days: AppleEnergyCompare[]): { factor: number | null; days: number } {
  const xs = days.map((d) => d.impliedFactor).filter((x): x is number => x != null);
  return { factor: xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null, days: xs.length };
}
