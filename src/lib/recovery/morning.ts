/**
 * v3.8 AT5 · Control de la mañana: zonas propias, síntomas sí/no, VFC por series y nota (puro, sin BD).
 *
 * Salud (art. 9): todo se guarda cifrado (`sealJson`) en `BodyZone`, `MorningSymptom` y `MorningCheck`; en claro solo
 * la fecha. Sin valores por defecto: una zona o un síntoma se pregunta solo los días que la usuaria marcó; la VFC por
 * series, solo si marcó sus días (`prefs.morningHrvDays`). Nada de zonas ni cifras personales en este fichero.
 * `lib/ai/**` no importa `lib/recovery/morning*` (`architecture.ts`).
 */
import { z } from "zod";

import { BODY_AREA_LABEL, type BodyAreaName } from "./injury-rules";

export const MAX_ZONES = 20;
export const MAX_SYMPTOMS = 20;
/** Lecturas de VFC por mañana (la media es la que se guarda). */
export const MAX_HRV_READINGS = 10;
/** Mismo rango que `recoverySchema.hrvRmssdMs`. */
export const HRV_MIN = 1;
export const HRV_MAX = 300;

export const SIDES = ["none", "left", "right", "both"] as const;
export type Side = (typeof SIDES)[number];
export const SIDE_LABEL: Record<Side, string> = { none: "Sin lado", left: "Izquierda", right: "Derecha", both: "Ambos lados" };
export const SIDE_SHORT: Record<Side, string> = { none: "", left: "izq.", right: "dcha.", both: "ambos" };

/** Días ISO: 1 = lunes … 7 = domingo. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_SHORT: Record<number, string> = { 1: "L", 2: "M", 3: "X", 4: "J", 5: "V", 6: "S", 7: "D" };
export const WEEKDAY_LABEL: Record<number, string> = { 1: "lunes", 2: "martes", 3: "miércoles", 4: "jueves", 5: "viernes", 6: "sábado", 7: "domingo" };

const name = z.string().trim().min(1, "Pon un nombre").max(40);
/** Sin días no hay control: hay que marcar al menos uno (no se propone ninguno). */
const days = z
  .array(z.number().int().min(1).max(7))
  .min(1, "Marca al menos un día")
  .max(7)
  .transform((d) => [...new Set(d)].sort((a, b) => a - b));

/** v3.8 AT6 · zona del cuerpo de una lesión que esta zona propia sigue (opcional): así el escalón de AT2 la casa con el dolor de la sesión. */
const area = z.enum(Object.keys(BODY_AREA_LABEL) as [BodyAreaName, ...BodyAreaName[]]).nullable();
export const zoneInputSchema = z.object({ name, side: z.enum(SIDES), days, area: area.optional() }).strict();
export const zonePatchSchema = z.object({ name: name.optional(), side: z.enum(SIDES).optional(), days: days.optional(), archived: z.boolean().optional(), area: area.optional() }).strict();
export const symptomInputSchema = z.object({ name, days }).strict();
export const symptomPatchSchema = z.object({ name: name.optional(), days: days.optional(), archived: z.boolean().optional() }).strict();

export type StoredZone = { name: string; side: Side; days: number[]; archived: boolean; area?: BodyAreaName | null };
export type StoredSymptom = { name: string; days: number[]; archived: boolean };
export type Zone = StoredZone & { id: string };
export type Symptom = StoredSymptom & { id: string };

const id = z.string().min(1).max(40);
export const morningInputSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    zones: z.record(id, z.number().int().min(0).max(10)).default({}),
    symptoms: z.record(id, z.boolean()).default({}),
    hrv: z.array(z.number().min(HRV_MIN).max(HRV_MAX)).max(MAX_HRV_READINGS).default([]),
    note: z.string().trim().max(500).default(""),
    /** Hora del móvil al guardar (ms): un reenvío antiguo de la bandeja no pisa uno más nuevo. */
    savedAt: z.number().int().positive().optional(),
    clientKey: z.string().min(8).max(64).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v.zones).length <= MAX_ZONES && Object.keys(v.symptoms).length <= MAX_SYMPTOMS, "Demasiadas zonas o síntomas");
export type MorningInput = z.infer<typeof morningInputSchema>;

/** Lo guardado (cifrado) de un día. `hrvWritten` = media que este control copió en `RecoveryMetrics.hrvRmssdMs`. */
export type StoredCheck = { zones: Record<string, number>; symptoms: Record<string, boolean>; hrv: number[]; note: string; savedAt: number; hrvWritten: number | null };

/** Día ISO de la semana (1 = lunes) de un día `AAAA-MM-DD` (ya de Madrid). */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** ¿Toca preguntar este elemento ese día? Sin días marcados, nunca (no hay valor por defecto). */
export const dueOn = (item: { days: number[] | null | undefined; archived?: boolean }, day: string) => !item.archived && Boolean(item.days?.includes(isoWeekday(day)));

/** Media de las lecturas de VFC (rMSSD), a una décima. Sin lecturas = null (nunca 0). */
export function hrvMean(readings: number[]): number | null {
  const ok = readings.filter((r) => Number.isFinite(r) && r >= HRV_MIN && r <= HRV_MAX);
  if (!ok.length) return null;
  return Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 10) / 10;
}

/** Texto de los días: «todos los días», «lunes» o «L, X, V». */
export function daysLabel(d: number[]): string {
  if (d.length === 7) return "todos los días";
  if (d.length === 1) return `solo ${WEEKDAY_LABEL[d[0]]}`;
  return d.map((x) => WEEKDAY_SHORT[x]).join(", ");
}

export const zoneLabel = (z: { name: string; side: Side }) => (z.side === "none" ? z.name : `${z.name} (${SIDE_SHORT[z.side]})`);

/**
 * Decide si un envío se aplica: la misma clave ya aplicada = no (reenvío de la bandeja tras perder la respuesta);
 * uno con `savedAt` anterior al guardado = no (un reenvío antiguo no pisa lo más nuevo).
 */
export function shouldApply(prev: { clientKey: string | null; savedAt: number } | null, next: { clientKey?: string; savedAt: number }): boolean {
  if (!prev) return true;
  if (next.clientKey && prev.clientKey === next.clientKey) return false;
  return next.savedAt >= prev.savedAt;
}

/** Controles antiguos (columnas de `RecoveryMetrics`, Puerta 0.3): se muestran como zonas importadas, solo lectura. */
export const LEGACY_ZONES = [
  { field: "squeezePain", name: "Squeeze", kind: "pain" },
  { field: "heelPain", name: "Talón", kind: "pain" },
  { field: "elbowSymptoms", name: "Codo", kind: "symptom" },
] as const;
export type LegacyRow = { date: string; squeezePain: number | null; heelPain: number | null; elbowSymptoms: boolean | null };
