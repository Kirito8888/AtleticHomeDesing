/**
 * v3.8 AT6 · Dolor ligado a una sesión en tres momentos (durante, a la hora, al día siguiente). Puro, sin BD.
 *
 * Salud (art. 9): se guarda cifrado (`sealJson`) en `SessionPain`; en claro solo sesión, momento, fecha y clave.
 * Las zonas son las propias de AT5 (`BodyZone`). Sin valores por defecto: sin tocar una zona = sin dato (nunca 0).
 * Los tiempos de aviso son del producto (cuándo toca preguntar), no umbrales personales de dolor.
 * `lib/ai/**` no importa `lib/recovery/session-pain*` (`architecture.ts`).
 */
import { z } from "zod";

import { MAX_ZONES } from "./morning";

export const MOMENTS = ["DURING", "HOUR", "NEXT_DAY"] as const;
export type Moment = (typeof MOMENTS)[number];
export const MOMENT_LABEL: Record<Moment, string> = { DURING: "Durante", HOUR: "A la hora", NEXT_DAY: "Al día siguiente" };
/** Para la URL de la hoja (`?m=`). */
export const MOMENT_SLUG: Record<Moment, string> = { DURING: "durante", HOUR: "hora", NEXT_DAY: "dia-siguiente" };
export const momentFromSlug = (s: string | null | undefined): Moment | null => MOMENTS.find((m) => MOMENT_SLUG[m] === s) ?? null;

const H = 3600e3;
/** Ventana de cada aviso, contada desde el cierre: no antes de `from`, no después de `to` (pasada la ventana, no molesta). */
export const FOLLOW_UP_WINDOW: Record<"HOUR" | "NEXT_DAY", { from: number; to: number }> = {
  HOUR: { from: 1 * H, to: 12 * H },
  NEXT_DAY: { from: 24 * H, to: 48 * H },
};

export function followUpDue(closedAt: Date, moment: "HOUR" | "NEXT_DAY", now: Date): boolean {
  const el = now.getTime() - closedAt.getTime();
  const w = FOLLOW_UP_WINDOW[moment];
  return el >= w.from && el <= w.to;
}

const id = z.string().min(1).max(40);
export const painInputSchema = z
  .object({
    sessionId: id,
    moment: z.enum(MOMENTS),
    zones: z.record(id, z.number().int().min(0).max(10)).default({}),
    /** Hora del móvil al guardar (ms): un reenvío antiguo de la bandeja no pisa uno más nuevo. */
    savedAt: z.number().int().positive().optional(),
    clientKey: z.string().min(8).max(64).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v.zones).length <= MAX_ZONES, "Demasiadas zonas");
export type PainInput = z.infer<typeof painInputSchema>;

/** Lo guardado (cifrado) de un momento. */
export type StoredPain = { zones: Record<string, number>; savedAt: number };

/** Dolor de una sesión: un mapa de zona → valor por momento (solo los anotados). */
export type SessionPainView = Partial<Record<Moment, Record<string, number>>>;

/** El peor valor de las zonas pedidas entre los momentos pedidos; `null` si no hay ningún dato (nunca 0). */
export function worstPain(view: SessionPainView, zoneIds: string[], moments: readonly Moment[] = MOMENTS): number | null {
  let best: number | null = null;
  for (const m of moments)
    for (const z of zoneIds) {
      const v = view[m]?.[z];
      if (v != null && (best == null || v > best)) best = v;
    }
  return best;
}

/** Texto genérico del aviso (sin zona ni cifras: sale por push y Telegram). */
export function followUpText(moment: "HOUR" | "NEXT_DAY", url: string) {
  return {
    title: "Atlenza · ¿cómo estás?",
    body: moment === "HOUR" ? "Ha pasado un rato desde tu sesión. Anota cómo notas el cuerpo, con un toque." : "Ayer entrenaste. Anota cómo te levantas hoy, con un toque.",
    url,
    tag: `health-pain-${moment === "HOUR" ? "hour" : "next-day"}`,
  };
}

export const followUpKey = (sessionId: string, moment: "HOUR" | "NEXT_DAY") => `session-pain:${sessionId}:${moment === "HOUR" ? "hour" : "next-day"}`;
