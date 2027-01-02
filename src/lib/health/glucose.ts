/**
 * NC10 · Glucosa: unidades de lectura y banda objetivo. Puro. Se guarda siempre en mg/dL; mmol/L solo para mostrar (÷ 18,016).
 * La banda es de la usuaria (`prefs.glucoseTarget`): sin ella no se pinta ni se dice «dentro/fuera de rango».
 */
import { formatDateTime, formatDec } from "@/lib/format";

export type GlucoseUnit = "mgdl" | "mmol";
export const MMOL_FACTOR = 18.016;

export const glucoseValue = (mgdl: number, unit: GlucoseUnit) => (unit === "mmol" ? Math.round((mgdl / MMOL_FACTOR) * 10) / 10 : Math.round(mgdl));
/** De la unidad de lectura a mg/dL (un decimal), que es como se guarda. */
export const glucoseToMgdl = (value: number, unit: GlucoseUnit) => Math.round((unit === "mmol" ? value * MMOL_FACTOR : value) * 10) / 10;
export const glucoseUnitLabel = (unit: GlucoseUnit) => (unit === "mmol" ? "mmol/L" : "mg/dL");
export const formatGlucose = (mgdl: number, unit: GlucoseUnit) => `${formatDec(glucoseValue(mgdl, unit), unit === "mmol" ? 1 : 0)} ${glucoseUnitLabel(unit)}`;

export type GlucoseSummary = { avg: number | null; min: number | null; max: number | null; count: number; inRangePct: number | null };

/** Resumen del día; `inRangePct` solo si hay banda y muestras (con solo el agregado no se puede decir). */
export function summarizeGlucose(mgdl: number[], target: { lowMgdl: number; highMgdl: number } | null): GlucoseSummary {
  if (!mgdl.length) return { avg: null, min: null, max: null, count: 0, inRangePct: null };
  const avg = mgdl.reduce((a, b) => a + b, 0) / mgdl.length;
  const inR = target ? mgdl.filter((v) => v >= target.lowMgdl && v <= target.highMgdl).length : null;
  return { avg: Math.round(avg * 10) / 10, min: Math.min(...mgdl), max: Math.max(...mgdl), count: mgdl.length, inRangePct: inR == null ? null : Math.round((inR / mgdl.length) * 100) };
}

/** Texto de la gráfica (lector de pantalla y resumen visible). */
export function glucoseSummaryText(s: GlucoseSummary, unit: GlucoseUnit): string {
  if (s.avg == null || s.min == null || s.max == null) return "Sin datos de glucosa este día.";
  const base = `${s.count ? `${s.count} muestras` : "Resumen del día"}: media ${formatGlucose(s.avg, unit)}, mínimo ${formatGlucose(s.min, unit)}, máximo ${formatGlucose(s.max, unit)}.`;
  return s.inRangePct == null ? base : `${base} ${s.inRangePct} % dentro de tu rango.`;
}

/** Minutos desde las 00:00 en Madrid de un instante ISO (eje horizontal de la gráfica del día). */
export function madridMinutes(iso: string): number {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return g("hour") * 60 + g("minute");
}
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** «HH:mm:ss» en Madrid de un instante ISO (etiqueta única de cada muestra en la tabla). */
export const madridClock = (iso: string): string => formatDateTime(iso, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
