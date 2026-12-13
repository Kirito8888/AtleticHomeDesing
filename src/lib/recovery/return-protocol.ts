import { z } from "zod";

import type { CapRule } from "@/lib/training/throw-count";

/**
 * Vuelta tras lesión por fases: plantilla genérica editable (puro).
 * v3.7 AT2 · cada fase gana `throwCap`, `intensityMax` y `advanceAfter`, todos opcionales y SIN valor por defecto
 * (el JSON antiguo sigue valiendo). `since` (inicio de la fase) solo lo escribe el servidor al aceptar un escalón.
 */
const phaseSchema = z.object({
  name: z.string().min(1).max(80),
  maxPain: z.number().int().min(0).max(10),
  criteria: z.array(z.object({ text: z.string().min(1).max(160), done: z.boolean() })).max(10),
  /** Topes de lanzamientos de la fase (por sesión y por semana lunes-domingo, contados con `countThrows`). Mandan sobre los de AT3. */
  throwCap: z
    .object({ session: z.number().int().min(1).max(1000).nullish(), week: z.number().int().min(1).max(5000).nullish() })
    .nullish(),
  /** Intensidad máxima (texto libre o «70 %»): solo se muestra. */
  intensityMax: z.string().trim().min(1).max(60).nullish(),
  /** Sesiones seguidas sin dolor por encima de `maxPain` para proponer subir. */
  advanceAfter: z.number().int().min(1).max(30).nullish(),
  /** Inicio de la fase (ISO). Lo pone el servidor; el cliente no lo decide. */
  since: z.iso.datetime({ offset: true }).nullish(),
});
export const protocolPhasesSchema = z.array(phaseSchema).min(1).max(8);
export type ProtocolPhases = z.infer<typeof protocolPhasesSchema>;
export type ProtocolPhase = ProtocolPhases[number];

const c = (...texts: string[]) => texts.map((text) => ({ text, done: false }));
/** Plantilla genérica: sin cifras de carga (topes, intensidad ni nº de sesiones); los pone la usuaria o su fisio. */
export function defaultProtocol(limitsThrowing: boolean): ProtocolPhases {
  return [
    { name: "1 · Calmar", maxPain: 2, criteria: c("Sin dolor en reposo ni en el día a día", "Movilidad completa sin dolor") },
    { name: "2 · Fuerza sin dolor", maxPain: 2, criteria: c("Fuerza de la zona sin dolor (ejercicios básicos)", "Comparada con el otro lado, sin diferencia clara") },
    { name: "3 · Carrera e impacto", maxPain: 2, criteria: c("Trote 10 min sin dolor", "Saltos a dos y a una pierna sin dolor", "Al día siguiente, sin más dolor") },
    {
      name: limitsThrowing ? "4 · Lanzamientos progresivos" : "4 · Entrenamiento específico",
      maxPain: 1,
      criteria: limitsThrowing ? c("Lanzamientos desde parado, implemento ligero, sin dolor", "Carrera corta sin dolor", "Carrera completa sin dolor") : c("Sesión normal a media intensidad sin dolor"),
    },
    { name: "5 · Vuelta completa", maxPain: 1, criteria: c("Una semana de entreno normal sin dolor", "Visto bueno de tu fisio o médica") },
  ];
}

/**
 * Primera fase con criterios sin cumplir (o la última). Desde AT2 NO decide la fase actual (es la columna `current`,
 * que solo cambia con «Aceptar»); se conserva por compatibilidad.
 */
export function currentPhase(phases: ProtocolPhases): number {
  const i = phases.findIndex((p) => p.criteria.some((x) => !x.done));
  return i === -1 ? phases.length - 1 : i;
}

/** Acota la fase guardada a las que existen (una fase borrada no deja `current` fuera de rango). */
export function clampPhase(phases: ProtocolPhases, current: number): number {
  return Math.max(0, Math.min(phases.length - 1, Number.isInteger(current) ? current : 0));
}

/** ¿El dolor de hoy permite seguir en la fase? */
export function painAllows(phases: ProtocolPhases, phase: number, pain: number): boolean {
  return pain <= phases[phase].maxPain;
}

/** Topes de la fase como reglas de tope (claves propias): sustituyen a las de AT3 del mismo tipo. */
export function protocolCapRules(phase: Pick<ProtocolPhase, "name" | "throwCap"> | null | undefined): CapRule[] {
  const out: CapRule[] = [];
  const cap = phase?.throwCap;
  if (cap?.session) out.push({ key: "return-cap-session", kind: "throw-cap-session", params: { max: cap.session }, message: `Tope de la fase «${phase!.name}» de tu vuelta tras lesión.` });
  if (cap?.week) out.push({ key: "return-cap-week", kind: "throw-cap-week", params: { max: cap.week }, message: `Tope semanal de la fase «${phase!.name}» de tu vuelta tras lesión.` });
  return out;
}

/**
 * Topes que se aplican (puro): con protocolo activo, los de su fase sustituyen a los de AT3 del mismo tipo y se
 * evalúan aunque no haya «qué cuenta» configurado (`countThrows` suma todo: lo más prudente). Lo que la fase no
 * define sigue con la regla de AT3 (y su Puerta 0.7).
 */
export function effectiveCapHitsInput(ruleCaps: CapRule[], protocolCaps: CapRule[]): { protocol: CapRule[]; rules: CapRule[] } {
  const overridden = new Set(protocolCaps.map((r) => r.kind));
  return { protocol: protocolCaps, rules: ruleCaps.filter((r) => !overridden.has(r.kind)) };
}
