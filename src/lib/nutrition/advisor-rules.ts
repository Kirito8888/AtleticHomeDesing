/**
 * NC11 · Consejos breves de nutrición por reglas deterministas (sin IA). Puro. Solo para la dueña.
 * Referencias fijas (no umbrales personales). **Sin dato nunca es «bajo»**. El consejo de energía (`ea`) es solo de pantalla:
 * `advisor-facts.ts` lo deja fuera de lo que puede ver la IA local.
 */
import type { GoalRow } from "./nutrient-goals";
import type { Totals } from "./report";

export type Tip = { id: string; kind: "log" | "low" | "high" | "fat" | "ea" | "nodata"; level: "info" | "warn"; text: string; why: string; href: string | null };

export type AdvisorInput = {
  days: number;
  logged: number;
  missingRanges: string[];
  avg: Totals | null;
  rows: GoalRow[];
  /** Disponibilidad energética baja (solo pantalla). */
  eaLow: boolean;
};

export const MIN_LOGGED = 4;
export const MAX_TIPS = 5;
export const MAX_LOW = 3;
/** Grasas saturadas: máximo 10 % de las kcal (OMS/EFSA, `FAT_REFS`). */
export const SAT_FAT_MAX_PCT = 10;

const KCAL_PER_G_FAT = 9;
const fmt = (n: number, unit: string) => `${Math.round(n * 10) / 10 === Math.round(n) ? Math.round(n) : Math.round(n * 10) / 10} ${unit}`;

export function advisorTips(i: AdvisorInput): Tip[] {
  if (i.logged === 0 || !i.avg) {
    return [{ id: "nodata", kind: "nodata", level: "info", text: "Aún sin datos suficientes: anota tus comidas para recibir consejos.", why: "No hay ninguna toma en los últimos 7 días.", href: "/nutrition" }];
  }
  const tips: Tip[] = [];
  if (i.logged < MIN_LOGGED) {
    tips.push({
      id: "log",
      kind: "log",
      level: "warn",
      text: `Solo registraste ${i.logged} de ${i.days} días: las medias son poco fiables. Sin registro: ${i.missingRanges.join(", ")}.`,
      why: `Regla: menos de ${MIN_LOGGED} días con alguna toma en la semana.`,
      href: "/nutrition",
    });
  }
  const lows = i.rows.filter((r) => r.avg != null && r.min != null && r.avg < r.min).sort((a, b) => a.avg! / a.min! - b.avg! / b.min!).slice(0, MAX_LOW);
  for (const r of lows) {
    tips.push({
      id: `low:${r.key}`,
      kind: "low",
      level: "warn",
      text: `${r.label}: media de ${fmt(r.avg!, r.unit)} al día, por debajo del mínimo de ${fmt(r.min!, r.unit)}.`,
      why: "Regla: media de los días con registro < mínimo del objetivo. Los nutrientes sin datos no cuentan como bajos.",
      href: `/nutrition/ricos-en?n=${r.key}`,
    });
  }
  for (const r of i.rows.filter((x) => x.avg != null && x.max != null && x.avg > x.max).slice(0, MAX_LOW)) {
    tips.push({
      id: `high:${r.key}`,
      kind: "high",
      level: "warn",
      text: `${r.label}: media de ${fmt(r.avg!, r.unit)} al día, por encima del máximo de ${fmt(r.max!, r.unit)}. Conviene reducirlo.`,
      why: "Regla: media de los días con registro > máximo del objetivo.",
      href: null,
    });
  }
  const sat = i.rows.find((r) => r.key === "saturatedFat")?.avg;
  if (sat != null && i.avg.kcal > 0) {
    const pct = (sat * KCAL_PER_G_FAT * 100) / i.avg.kcal;
    if (pct > SAT_FAT_MAX_PCT) {
      tips.push({
        id: "fat:saturated",
        kind: "fat",
        level: "warn",
        text: `Las grasas saturadas son el ${Math.round(pct)} % de tus kcal (máximo recomendado ${SAT_FAT_MAX_PCT} %).`,
        why: `Regla: gramos × 9 ÷ kcal medias > ${SAT_FAT_MAX_PCT} %.`,
        href: null,
      });
    }
  }
  if (i.eaLow) {
    tips.push({ id: "ea", kind: "ea", level: "warn", text: "Tu disponibilidad energética de la semana es baja: revisa cuánto comes respecto a lo que entrenas.", why: "Regla: estado «baja» en Disponibilidad energética.", href: "/nutrition/disponibilidad" });
  }
  if (!tips.length) {
    tips.push({ id: "ok", kind: "nodata", level: "info", text: "Sin avisos esta semana: los nutrientes con datos están dentro de tus objetivos.", why: "Ninguna regla se activó con los datos registrados.", href: null });
  }
  return tips.sort((a, b) => (a.level === b.level ? 0 : a.level === "warn" ? -1 : 1)).slice(0, MAX_TIPS);
}
