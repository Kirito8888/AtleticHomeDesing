import type { CoachScope } from "@/generated/prisma/enums";

/**
 * v3.13 E10 · Reclamar la ficha: textos y reglas puras. Sin zod ni `server-only`: lo usa el formulario público.
 */
export const CLAIM_DAYS = { default: 7, max: 14 } as const;

/** Ámbitos que la atleta puede conceder a su entrenadora. `health` = nunca nace marcado y pide su propio consentimiento. */
export const CLAIM_SCOPES: ReadonlyArray<{ value: CoachScope; label: string; health?: "recoveryConsent" | "nutritionConsent" }> = [
  { value: "LOAD", label: "Carga y marcas" },
  { value: "SESSIONS", label: "Sesiones" },
  { value: "PLANNING", label: "Planificación" },
  { value: "REPORTS", label: "Informes" },
  { value: "RECOVERY", label: "Recuperación y lesiones (datos de salud)", health: "recoveryConsent" },
  { value: "NUTRITION", label: "Nutrición (diario, objetivos e informe)", health: "nutritionConsent" },
];

/** Años cumplidos en `today` («AAAA-MM-DD» de Madrid), por calendario. */
export function ageOn(birth: string, today: string): number {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** Mensaje único: no distingue inexistente, usado, caducado, revocado, archivada o limitada. */
export const CLAIM_INVALID = "El enlace no es válido: ha caducado, ya se ha usado o tu entrenadora lo ha anulado. Pídele otro.";

export interface ClaimPreview {
  coach: string;
  expiresAt: string;
  sessions: number;
  plans: number;
  marks: number;
  tests: number;
}
