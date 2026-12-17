import { z } from "zod";

import { localDay } from "@/lib/dates";
import { glucoseFrom, parseAppleInstant, respRateFrom, spo2From, tempCFrom } from "@/lib/integrations/apple-units";
import { quantity } from "@/lib/integrations/apple-units-schema";

/**
 * NC10 · Series diarias de Apple Salud (pasos, FC del día, temperatura, resp., SpO2, glucosa y energía activa/basal). Puro: sin BD.
 * Solo de la dueña. Solo los pasos pueden llegar a la IA (`lib/health/steps.ts`); el resto sigue las reglas de RECOVERY y
 * la temperatura nunca se cruza con el ciclo (`architecture.test.ts`). Glucosa: unidad explícita (mg/dL o mmol/L), nunca adivinada.
 */

export interface SeriesFields {
  steps: number | null;
  hrAvg: number | null;
  hrMin: number | null;
  hrMax: number | null;
  tempC: number | null;
  respRate: number | null;
  spo2Avg: number | null;
  spo2Min: number | null;
  glucoseAvg: number | null;
  glucoseMin: number | null;
  glucoseMax: number | null;
  glucoseCount: number | null;
  activeKcal: number | null;
  basalKcal: number | null;
}
export const SERIES_KEYS: Array<keyof SeriesFields> = [
  "steps", "hrAvg", "hrMin", "hrMax", "tempC", "respRate", "spo2Avg", "spo2Min", "glucoseAvg", "glucoseMin", "glucoseMax", "glucoseCount", "activeKcal", "basalKcal",
];
export const EMPTY_SERIES: SeriesFields = Object.fromEntries(SERIES_KEYS.map((k) => [k, null])) as unknown as SeriesFields;

export interface GlucosePoint {
  /** Instante (UTC) y día de Madrid al que cuenta. */
  at: Date;
  day: string;
  mgdl: number;
}

export const hasSeries = (s: SeriesFields | null | undefined) => !!s && SERIES_KEYS.some((k) => s[k] != null);

const MAX_SAMPLES_PER_DAY = 300;
const rInt = (n: number | null | undefined) => (n == null ? null : Math.round(n));

const instant = z
  .string()
  .trim()
  .transform((s, ctx) => {
    const d = parseAppleInstant(s);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Fecha y hora: ISO 8601 (con o sin zona) o «AAAA-MM-DD HH:mm:ss ±hhmm»" });
      return z.NEVER;
    }
    return d;
  });

/** Una muestra de glucosa: `value` lleva SIEMPRE unidad («98 mg/dL», «5,4 mmol/L»); un número desnudo se rechaza. */
export const glucoseSampleSchema = z.object({ at: instant, value: quantity("mgdl", 0, 100_000) });

/** Campos del Atajo que forman las series (se mezclan en `healthDaySchema`). */
export const seriesShape = {
  steps: quantity("steps", 0, 200_000),
  hrAvg: quantity("bpm", 25, 250),
  hrMin: quantity("bpm", 25, 250),
  hrMax: quantity("bpm", 25, 250),
  tempC: quantity("degC", 0, 200),
  respRate: quantity("rpm", 0, 200),
  spo2: z.unknown().optional(),
  glucose: quantity("mgdl", 0, 100_000),
  glucoseMin: quantity("mgdl", 0, 100_000),
  glucoseMax: quantity("mgdl", 0, 100_000),
  glucoseSamples: z.array(glucoseSampleSchema).max(MAX_SAMPLES_PER_DAY).optional(),
  activeKcal: quantity("kcal", 0, 20_000),
  basalKcal: quantity("kcal", 0, 20_000),
};

type Raw = { [K in keyof typeof seriesShape]?: z.infer<(typeof seriesShape)[K]> } & { spo2?: unknown };

/** Valores ya parseados → series de un día (rangos y redondeos aplicados; fuera de rango = null, no rechaza el día). */
export function buildSeries(d: Raw): SeriesFields {
  const spo2 = typeof d.spo2 === "number" ? spo2From(d.spo2) : typeof d.spo2 === "string" ? spo2From(Number(d.spo2.replace(",", ".").replace("%", "").trim())) : null;
  const s: SeriesFields = {
    steps: rInt(d.steps),
    hrAvg: rInt(d.hrAvg),
    hrMin: rInt(d.hrMin),
    hrMax: rInt(d.hrMax),
    tempC: tempCFrom(d.tempC),
    respRate: respRateFrom(d.respRate),
    spo2Avg: spo2,
    spo2Min: null,
    glucoseAvg: glucoseFrom(d.glucose),
    glucoseMin: glucoseFrom(d.glucoseMin),
    glucoseMax: glucoseFrom(d.glucoseMax),
    glucoseCount: null,
    activeKcal: rInt(d.activeKcal),
    basalKcal: rInt(d.basalKcal),
  };
  if (s.steps != null && (s.steps < 0 || s.steps > 200_000)) s.steps = null;
  return s;
}

/** Agregado de glucosa de un día a partir de sus muestras (media, mínimo, máximo y recuento). */
export function glucoseAggregate(mgdl: number[]): Pick<SeriesFields, "glucoseAvg" | "glucoseMin" | "glucoseMax" | "glucoseCount"> {
  if (!mgdl.length) return { glucoseAvg: null, glucoseMin: null, glucoseMax: null, glucoseCount: null };
  const sum = mgdl.reduce((a, b) => a + b, 0);
  return { glucoseAvg: Math.round((sum / mgdl.length) * 10) / 10, glucoseMin: Math.min(...mgdl), glucoseMax: Math.max(...mgdl), glucoseCount: mgdl.length };
}

export const samplePoint = (at: Date, mgdl: number): GlucosePoint | null => {
  const v = glucoseFrom(mgdl);
  return v == null ? null : { at, day: localDay(at), mgdl: v };
};

/** Fusiona dos series del mismo día: gana el último valor presente de cada campo. */
export function mergeSeries(a: SeriesFields | null | undefined, b: SeriesFields | null | undefined): SeriesFields | null {
  if (!a && !b) return null;
  const out = { ...EMPTY_SERIES, ...(a ?? {}) } as SeriesFields;
  for (const k of SERIES_KEYS) if (b && b[k] != null) (out as unknown as Record<string, number | null>)[k] = b[k];
  return out;
}

/** Importación de muestras de glucosa de `export.xml` (hasta 2000 por envío). Cada valor lleva unidad; sin ella → 422. */
export const glucoseImportSchema = z
  .object({ samples: z.array(glucoseSampleSchema).min(1).max(2000) })
  .transform((b) => b.samples.flatMap((x) => (x.value != null ? [samplePoint(x.at, x.value)] : [])).filter((p): p is GlucosePoint => p != null));
