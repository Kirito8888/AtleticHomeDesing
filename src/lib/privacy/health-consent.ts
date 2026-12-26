import "server-only";

import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { CONSENT_TEXT, recordConsent } from "@/lib/privacy/service";
import type { AuditContext } from "@/lib/security/audit";

/**
 * v3.15 · Consentimiento de salud (art. 9.2.a RGPD): expreso, informado y anterior a guardar nada. Lo da la persona con el texto
 * delante y una casilla sin marcar; **la app nunca lo anota sola**. Sin él, `requireUser` corta toda escritura de salud
 * (`needsHealthConsent` en `request-context.ts`). Retirarlo borra lo guardado (`health-erase.ts`).
 */
export const HEALTH_REQUIRED = "Para guardar datos de salud falta tu consentimiento: puedes darlo en Ajustes → Privacidad y derechos.";

/** ¿Está concedido el texto vigente? Lo concedido con uno anterior no vale: no nombraba todo lo que se guarda. */
export async function hasHealthConsent(userId: string): Promise<boolean> {
  const last = await prisma.consent.findFirst({ where: { userId, purpose: "HEALTH" }, orderBy: { createdAt: "desc" }, select: { granted: true, version: true } });
  return Boolean(last?.granted && last.version === CONSENT_TEXT.HEALTH.version);
}

/** Para lo que no pasa por la ruta de salud: molestias dentro de una sesión, dolor al cerrarla, token de Apple, restaurar. */
export async function assertHealthConsent(userId: string) {
  if (!(await hasHealthConsent(userId))) throw new ApiError(403, HEALTH_REQUIRED, { code: "health_consent" });
}

export async function grantHealthConsent(userId: string, ctx: AuditContext = {}) {
  if (!(await hasHealthConsent(userId))) await recordConsent(userId, "HEALTH", true, ctx);
}
