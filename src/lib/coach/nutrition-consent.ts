import "server-only";

import { prisma } from "@/lib/prisma";
import { COACH_ALLERGIES, allergiesConsented } from "@/lib/coach/allergy-consent";
import { recordConsent } from "@/lib/privacy/service";
import type { AuditContext } from "@/lib/security/audit";

/**
 * v3.6 NC12 · Propósito del consentimiento para que una profesional (entrenadora, nutricionista o staff de un club) vea
 * el diario, los objetivos y el informe de nutrición. Como `COACH_RECOVERY`: el ámbito `NUTRITION` nunca nace marcado,
 * activarlo es un acto expreso que queda anotado y, sin el último consentimiento concedido, el ámbito no da acceso.
 */
export const COACH_NUTRITION = "COACH_NUTRITION" as const;

/** Atletas (de las pedidas) cuyo último consentimiento `COACH_NUTRITION` está concedido. */
export async function nutritionConsented(athleteIds: string[]): Promise<Set<string>> {
  if (!athleteIds.length) return new Set();
  const rows = await prisma.consent.findMany({
    where: { userId: { in: athleteIds }, purpose: COACH_NUTRITION },
    orderBy: { createdAt: "desc" },
    distinct: ["userId"],
    select: { userId: true, granted: true },
  });
  return new Set(rows.filter((r) => r.granted).map((r) => r.userId));
}

/**
 * Tras cambiar los ámbitos de la atleta: si activa NUTRITION de forma expresa → consentimiento concedido;
 * si ya no queda ningún vínculo o club activo con NUTRITION → consentimiento retirado.
 */
export async function syncNutritionConsent(athleteId: string, ctx: AuditContext, added: boolean) {
  const consented = (await nutritionConsented([athleteId])).has(athleteId);
  if (added) {
    if (!consented) await recordConsent(athleteId, COACH_NUTRITION, true, ctx);
    return;
  }
  const [links, members] = await Promise.all([
    prisma.coachAthlete.count({ where: { athleteId, status: "ACTIVE", scopes: { has: "NUTRITION" } } }),
    prisma.orgMember.count({ where: { userId: athleteId, role: "ATHLETE", status: "ACTIVE", scopes: { has: "NUTRITION" } } }),
  ]);
  if (!links && !members) {
    if (consented) await recordConsent(athleteId, COACH_NUTRITION, false, ctx);
    // v3.6 NC14 · sin ningún acceso de nutrición, tampoco se comparten las alergias (no se reabre sola al volver a vincular)
    if ((await allergiesConsented([athleteId])).has(athleteId)) await recordConsent(athleteId, COACH_ALLERGIES, false, ctx);
  }
}
