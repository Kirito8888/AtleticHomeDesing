// v3.22 · Hora recomendada para acostarse. Puro y local: sin IA (lo vigila FORBIDDEN).

export interface BedtimeConfig {
  wake: string | null;
  latencyMin: number;
  prepMin: number;
  maxDebtExtraMin: number;
  hardExtraMin: number;
}

/** La deuda se reparte en varias noches, no en una. */
export const PAYBACK_NIGHTS = 4;

export interface BedtimeInput {
  targetH: number;
  /** `null` = sin noches registradas: no suma nada y se dice. */
  debtH: number | null;
  /** Hora (HH:MM) de lo primero de mañana, si tiene hora. */
  firstStart: string | null;
  hard: boolean;
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function bedtime(cfg: BedtimeConfig, input: BedtimeInput) {
  if (!cfg.wake) return null;
  const usual = toMinutes(cfg.wake);
  const early = input.firstStart === null ? null : toMinutes(input.firstStart) - cfg.prepMin;
  const wake = early !== null && early < usual ? early : usual;
  const debtExtra = input.debtH === null ? 0 : Math.min(Math.round((input.debtH * 60) / PAYBACK_NIGHTS), cfg.maxDebtExtraMin);
  const hardExtra = input.hard ? cfg.hardExtraMin : 0;
  const sleepMin = Math.round(input.targetH * 60) + debtExtra + hardExtra;
  // Redondeo hacia antes (múltiplos de 5 min)
  const bed = Math.floor((wake - sleepMin - cfg.latencyMin) / 5) * 5;
  return { bedtime: toHHMM(bed), wake: toHHMM(wake), early: wake < usual, sleepMin, debtExtraMin: debtExtra, hardExtraMin: hardExtra, noSleepData: input.debtH === null };
}
