import { formatNum } from "@/lib/format";

/** v3.22 · De dónde sale la hora, en una frase. */
export function bedtimeWhy(t: { wake: string; early: boolean; sleepMin: number; debtExtraMin: number; hardExtraMin: number; noSleepData: boolean; sessionsTomorrow: number }) {
  const parts = [
    `Te levantas a las ${t.wake}${t.early ? " (antes de lo habitual por lo de mañana)" : ""}`,
    `${formatNum(t.sleepMin / 60, 1)} h de sueño${t.debtExtraMin ? `, ${t.debtExtraMin} min de ellos para recuperar deuda` : ""}${t.hardExtraMin ? `${t.debtExtraMin ? " y" : ","} ${t.hardExtraMin} min por la sesión exigente de mañana` : ""}`,
    t.noSleepData ? "sin noches registradas, no se suma deuda" : null,
    t.sessionsTomorrow ? null : "mañana no hay sesión planificada",
  ];
  return `${parts.filter(Boolean).join(" · ")}.`;
}
