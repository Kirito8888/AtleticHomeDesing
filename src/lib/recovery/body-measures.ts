// Antropometría (v1.6): perímetros (cm) y pliegues (mm). Puro. Solo los ve su dueña.
// v3.8 AT7a · se guardan cifrados (`body-measures-service.ts`); aquí también la semana del domingo, la tendencia
// semanal (sin dato = null, nunca 0) y los topes de las fotos de progreso. El ISAK (composición corporal) va aparte.
import { z } from "zod";

import { isoDate } from "@/lib/date-schema";

export const GIRTHS = { brazo: "Brazo relajado", brazoTenso: "Brazo contraído", pecho: "Pecho", cintura: "Cintura", cadera: "Cadera", muslo: "Muslo", gemelo: "Gemelo" } as const;
export const SKINFOLDS = { triceps: "Tríceps", subescapular: "Subescapular", supraespinal: "Supraespinal", abdominal: "Abdominal", muslo: "Muslo", gemelo: "Gemelo" } as const;
export type Girth = keyof typeof GIRTHS;
export type Skinfold = keyof typeof SKINFOLDS;

export const bodyMeasureSchema = z
  .object({
    date: isoDate,
    girths: z.partialRecord(z.enum(Object.keys(GIRTHS) as [Girth, ...Girth[]]), z.number().min(10).max(250)).default({}),
    skinfolds: z.partialRecord(z.enum(Object.keys(SKINFOLDS) as [Skinfold, ...Skinfold[]]), z.number().min(2).max(80)).default({}),
  })
  .refine((m) => Object.keys(m.girths).length + Object.keys(m.skinfolds).length > 0, "Apunta al menos una medida");
export type BodyMeasureInput = z.infer<typeof bodyMeasureSchema>;

/** Suma de los 6 pliegues (solo si están todos: si no, no es comparable). */
export function skinfoldSum(s: Partial<Record<Skinfold, number>>): number | null {
  const keys = Object.keys(SKINFOLDS) as Skinfold[];
  return keys.every((k) => s[k] != null) ? Math.round(keys.reduce((a, k) => a + s[k]!, 0) * 10) / 10 : null;
}

/** Cambio de cada medida entre la primera y la última toma en que aparece. */
export function measureChanges(rows: Array<{ date: string; girths: Partial<Record<Girth, number>>; skinfolds: Partial<Record<Skinfold, number>> }>) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const change = (get: (r: (typeof rows)[number]) => number | undefined) => {
    const xs = sorted.flatMap((r) => (get(r) != null ? [{ date: r.date, v: get(r)! }] : []));
    return xs.length >= 2 ? { from: xs[0], to: xs.at(-1)!, diff: Math.round((xs.at(-1)!.v - xs[0].v) * 10) / 10 } : null;
  };
  return {
    girths: (Object.keys(GIRTHS) as Girth[]).flatMap((k) => {
      const c = change((r) => r.girths[k]);
      return c ? [{ key: k, label: GIRTHS[k], ...c }] : [];
    }),
    skinfoldSum: change((r) => skinfoldSum(r.skinfolds) ?? undefined),
  };
}

/** Medidas de una toma ya descifrada. */
export type MeasureRow = { id?: string; date: string; girths: Partial<Record<Girth, number>>; skinfolds: Partial<Record<Skinfold, number>> };

const DAY = 864e5;
/** Domingo de la semana lunes-domingo que contiene el día «AAAA-MM-DD» (ya es un día de Madrid). */
export function sundayOf(day: string): string {
  const t = Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // 0 = lunes … 6 = domingo
  return new Date(t + (6 - dow) * DAY).toISOString().slice(0, 10);
}

export type TrendWeek = { sunday: string; girths: Record<Girth, number | null>; skinfoldSum: number | null };

/**
 * Tendencia por semanas (lunes-domingo, una fila por domingo) de las últimas `weeks` hasta la de `today`, de la más
 * antigua a la más reciente. En cada semana vale la última toma que tiene esa medida; **sin dato = null, nunca 0**
 * (una semana sin medidas sale con todo a null). La suma de pliegues solo cuenta si la toma tiene los 6.
 */
export function weeklyTrend(rows: MeasureRow[], today: string, weeks = 12): TrendWeek[] {
  const last = sundayOf(today);
  const sundays = Array.from({ length: weeks }, (_, i) => new Date(Date.parse(`${last}T00:00:00Z`) - (weeks - 1 - i) * 7 * DAY).toISOString().slice(0, 10));
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  return sundays.map((sunday) => {
    const inWeek = sorted.filter((r) => sundayOf(r.date) === sunday);
    const latest = <T>(get: (r: MeasureRow) => T | null | undefined): T | null => {
      for (let i = inWeek.length - 1; i >= 0; i--) {
        const v = get(inWeek[i]);
        if (v != null) return v;
      }
      return null;
    };
    const girths = Object.fromEntries((Object.keys(GIRTHS) as Girth[]).map((k) => [k, latest((r) => r.girths[k])])) as Record<Girth, number | null>;
    return { sunday, girths, skinfoldSum: latest((r) => skinfoldSum(r.skinfolds)) };
  });
}

/** Perímetros con algún dato en la tendencia (para no pintar columnas vacías). */
export function trendGirths(trend: TrendWeek[]): Girth[] {
  return (Object.keys(GIRTHS) as Girth[]).filter((k) => trend.some((w) => w.girths[k] != null));
}

/**
 * Fotos de progreso (Puerta 0.5): techo fijo del producto y valores de partida. La usuaria los baja (o los sube hasta
 * el techo) en Ajustes (`prefs.progressPhotos`). No son umbrales de salud.
 */
export const PROGRESS_PHOTO_CEILING = { maxMb: 4, perSunday: 6 } as const;
export const PROGRESS_PHOTO_DEFAULTS = { maxMb: 2, perSunday: 3 } as const;

/** Topes efectivos: lo de Ajustes, recortado al techo; sin configurar, los valores de partida. */
export function progressPhotoLimits(p: { maxMb: number; perSunday: number } | null | undefined): { maxBytes: number; maxMb: number; perSunday: number } {
  const maxMb = Math.min(PROGRESS_PHOTO_CEILING.maxMb, Math.max(0.5, p?.maxMb ?? PROGRESS_PHOTO_DEFAULTS.maxMb));
  const perSunday = Math.min(PROGRESS_PHOTO_CEILING.perSunday, Math.max(1, Math.round(p?.perSunday ?? PROGRESS_PHOTO_DEFAULTS.perSunday)));
  return { maxBytes: Math.round(maxMb * 1024 * 1024), maxMb, perSunday };
}
