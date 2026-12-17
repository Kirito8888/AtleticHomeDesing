import type { ProtocolPhases } from "./return-protocol";

// AT13: sin zod, para que el panel de lesiones (cliente) no meta zod en el JS de la página.

/** Acota la fase guardada a las que existen (una fase borrada no deja `current` fuera de rango). */
export function clampPhase(phases: ProtocolPhases, current: number): number {
  return Math.max(0, Math.min(phases.length - 1, Number.isInteger(current) ? current : 0));
}

/** ¿El dolor de hoy permite seguir en la fase? */
export function painAllows(phases: ProtocolPhases, phase: number, pain: number): boolean {
  return pain <= phases[phase].maxPain;
}
