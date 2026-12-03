import { z } from "zod";

import { localDay } from "@/lib/dates";
import { timeSchema } from "@/lib/nutrition/entry-time";
import { madridWallToUtc } from "@/lib/integrations/apple-units";

/**
 * v3.5 NC7 · Ayuno (puro). Topes fijos de seguridad (no son umbrales personales): objetivo 1–48 h.
 * Solo para mayores de 18; sin fecha de nacimiento tampoco se ofrece (no se puede descartar que sea menor).
 * Nunca a la IA, la entrenadora, el informe ni el .ics.
 */
export const FASTING_SAFETY_NOTICE =
  "El ayuno no es para todo el mundo. No lo hagas si estás embarazada o en lactancia, si tienes o has tenido un trastorno de la conducta alimentaria, diabetes u otra enfermedad que requiera medicación o control de comidas, o si entrenas fuerte y notas mareo o debilidad. Si te encuentras mal, para y come. Ante la duda, consulta a tu médico o a una dietista-nutricionista.";
export const FASTING_LONG_NOTICE = "Más de 24 horas sin comer exige supervisión profesional. Si te sientes mal, para y come.";
export const FASTING_MINOR_TEXT = "El ayuno no está disponible para menores de 18 años.";
export const FASTING_NO_BIRTH_TEXT = "Añade tu fecha de nacimiento en el perfil para poder usar el ayuno.";
export const MIN_FAST_MIN = 60;
export const MAX_FAST_MIN = 48 * 60;
export const LONG_FAST_MIN = 24 * 60;

export type FastingEligibility = "ADULT" | "MINOR" | "UNKNOWN";

/** Mayoría de edad por año/mes/día de calendario (no por 365,25). `today` = «AAAA-MM-DD» de Madrid. */
export function fastingEligibility(birthDate: string | null | undefined, today: string): FastingEligibility {
  if (!birthDate) return "UNKNOWN";
  const [by, bm, bd] = birthDate.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age >= 18 ? "ADULT" : "MINOR";
}

export const targetSchema = z.number().int().min(MIN_FAST_MIN).max(MAX_FAST_MIN);
/** Instante ISO con zona, o «AAAA-MM-DDTHH:mm» sin zona = hora de pared de Madrid (como en Apple). */
export const instantSchema = z
  .string()
  .refine((s) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s) || !Number.isNaN(Date.parse(s)), "Fecha y hora no válidas")
  .transform((s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
    return m ? madridWallToUtc(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(s);
  });

export const fastStartSchema = z.object({ targetMinutes: targetSchema, startAt: instantSchema.optional(), note: z.string().trim().max(200).nullish() });
export const fastPatchSchema = z
  .object({ startAt: instantSchema, endAt: instantSchema.nullable(), targetMinutes: targetSchema, note: z.string().trim().max(200).nullable(), stop: z.literal(true) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nada que cambiar" });
export const scheduleSchema = z.object({ weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7), startTime: timeSchema, targetMinutes: targetSchema, active: z.boolean().default(true) });

/** Reglas de un ayuno (inicio no futuro, fin ≥ inicio y ≤ ahora, duración ≤ 7 días). Devuelve el mensaje de error o null. */
export function fastProblem(startAt: Date, endAt: Date | null, now: Date): string | null {
  if (startAt.getTime() > now.getTime() + 60_000) return "El inicio no puede estar en el futuro";
  if (endAt) {
    if (endAt.getTime() < startAt.getTime()) return "El fin no puede ser anterior al inicio";
    if (endAt.getTime() > now.getTime() + 60_000) return "El fin no puede estar en el futuro";
    if (endAt.getTime() - startAt.getTime() > 7 * 86_400_000) return "Un ayuno no puede durar más de 7 días";
  }
  return null;
}

export type FastLike = { startAt: Date; endAt: Date | null; targetMinutes: number };
export type ScheduleLike = { weekdays: number[]; startTime: string; targetMinutes: number; active: boolean };

/** Dos tramos [a,b) y [c,d) (el abierto llega hasta `now`) se solapan. */
export function overlaps(a: FastLike, b: FastLike, now: Date): boolean {
  const ae = (a.endAt ?? now).getTime();
  const be = (b.endAt ?? now).getTime();
  return a.startAt.getTime() < be && b.startAt.getTime() < ae;
}

export type FastStatus =
  | { state: "ACTIVE"; startAt: Date; targetMinutes: number; elapsedMin: number; plannedEndAt: Date; reached: boolean }
  | { state: "PLANNED"; startAt: Date; targetMinutes: number; plannedEndAt: Date; started: boolean }
  | { state: "NONE" };

const WEEKDAY_OF = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const addDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Inicio previsto de la ventana programada que cuenta ahora (la de hoy, o la de ayer si aún no ha terminado). */
export function plannedWindow(s: ScheduleLike, now: Date): { startAt: Date; plannedEndAt: Date } | null {
  if (!s.active) return null;
  const today = localDay(now);
  for (const d of [today, addDay(today, -1)]) {
    if (!s.weekdays.includes(WEEKDAY_OF(d))) continue;
    const [h, m] = s.startTime.split(":").map(Number);
    const [y, mo, da] = d.split("-").map(Number);
    const startAt = madridWallToUtc(Date.UTC(y, mo - 1, da, h, m));
    const plannedEndAt = new Date(startAt.getTime() + s.targetMinutes * 60_000);
    if (plannedEndAt.getTime() > now.getTime()) return { startAt, plannedEndAt };
  }
  return null;
}

/** Estado para «Hoy» y la página: ayuno abierto → ACTIVE; si no, ventana prevista (si hoy no se ha empezado ya uno) → PLANNED. */
export function fastStatus(now: Date, active: FastLike | null, schedule: ScheduleLike | null, lastStartAt: Date | null = null): FastStatus {
  if (active && !active.endAt) {
    const plannedEndAt = new Date(active.startAt.getTime() + active.targetMinutes * 60_000);
    const elapsedMin = Math.max(0, Math.floor((now.getTime() - active.startAt.getTime()) / 60_000));
    return { state: "ACTIVE", startAt: active.startAt, targetMinutes: active.targetMinutes, elapsedMin, plannedEndAt, reached: now >= plannedEndAt };
  }
  const w = schedule ? plannedWindow(schedule, now) : null;
  if (!w || !schedule) return { state: "NONE" };
  // si ya se hizo un ayuno que empezó dentro de esa ventana, no se vuelve a ofrecer
  if (lastStartAt && lastStartAt.getTime() >= w.startAt.getTime() - 3 * 3_600_000) return { state: "NONE" };
  return { state: "PLANNED", startAt: w.startAt, targetMinutes: schedule.targetMinutes, plannedEndAt: w.plannedEndAt, started: now >= w.startAt };
}

export function formatElapsed(min: number): string {
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, "0")} min`;
}
