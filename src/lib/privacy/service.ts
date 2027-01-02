import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { HEALTH_CONSENT_VERSION } from "@/lib/auth/constants";
import { prisma } from "@/lib/prisma";
import { recordEvent, type AuditContext } from "@/lib/security/audit";

/**
 * v1.7 · Privacidad (RGPD y LOPDGDD): historial de consentimientos, ejercicio de derechos y
 * limitación del tratamiento. Los textos informativos tienen versión: si cambian, se sube la versión
 * y el historial muestra qué texto aceptó cada persona.
 */
export const CONSENT_TEXT = {
  AI: {
    version: "2027-01-04",
    label: "IA (el proveedor que elijas)",
    text: "Envío al proveedor de IA que configures en Ajustes → IA (Google, OpenAI o compatible, Anthropic o un modelo local de este servidor; si no configuras ninguno y el servidor tiene clave, Google Gemini) de tus apuntes y preguntas, un resumen numérico de tus entrenos sin tu nombre, las fotos o textos que mandes y las respuestas del plan con IA (con las molestias que marques), para responderte. El informe semanal del coach incluye además datos de salud (art. 9 RGPD): sueño, variabilidad y frecuencia cardiaca, agujetas, readiness y pasos. Nunca ciclo, salud de la mujer, composición corporal ni finanzas. Los proveedores externos pueden tratarlos fuera del Espacio Económico Europeo según sus propias condiciones; un modelo local no saca nada del servidor. Al cambiar de proveedor se vuelve a pedir este consentimiento. Puedes retirarlo cuando quieras; no afecta a lo ya enviado.",
  },
  HEALTH: {
    version: HEALTH_CONSENT_VERSION,
    label: "Datos de salud",
    text: "Guardar en este servidor los datos de salud que anotes o importes: recuperación (sueño, variabilidad y frecuencia cardiaca, peso y lo que llegue de Apple Salud, glucosa incluida), lesiones y molestias, control de la mañana y dolor, bienestar, ciclo y salud de la mujer, composición corporal, medidas y fotos, marcadores propios, alergias, suplementos y citas. Sirven para darte avisos, tendencias y cálculos de entrenamiento y nutrición. Son datos especialmente protegidos (art. 9 RGPD). No los ve otra persona salvo que tú lo actives aparte, y la IA tiene su propio permiso. Sin aceptarlo puedes usar el resto de la app. Lo retiras cuando quieras en Ajustes → Privacidad y derechos, y entonces se borran.",
  },
  COACH: {
    version: "2026-10",
    label: "Acceso de tu entrenador/a",
    text: "Tu entrenador/a ve solo lo que marques (carga, sesiones, planificación o informes). Nunca ciclo, salud de la mujer, composición corporal ni finanzas. La recuperación y las lesiones son datos de salud y tienen su propio consentimiento.",
  },
  COACH_RECOVERY: {
    version: "2026-12-14",
    label: "Recuperación y lesiones para tu entrenador/a o club",
    text: "Tu entrenador/a o el staff de tu club ve tu recuperación (sueño, VFC, FC en reposo, readiness), tus lesiones, tu control de la mañana y el dolor que anotas tras las sesiones (sin tus notas), datos de salud (art. 9 RGPD). Nunca ve tus medidas ni tus fotos de progreso. Solo lo activas tú, de forma expresa; lo retiras quitando ese permiso o revocando el vínculo.",
  },
  COACH_NUTRITION: {
    version: "2026-12-06",
    label: "Nutrición para tu entrenador/a, nutricionista o club",
    text: "La profesional con la que tienes vínculo (o el staff de tu club) ve tu diario de comidas, tus objetivos y tu informe de nutrición, solo para leerlos, y puede enviarte menús de comidas que llegan como borrador y solo entran en tu plan si los aceptas (enteros o por días). Nunca ve tu peso, tu composición corporal, tu ciclo, tu salud cifrada, tu ayuno ni tu energía calculada con esos datos. Solo lo activas tú, de forma expresa; lo retiras quitando ese permiso o revocando el vínculo.",
  },
  COACH_ALLERGIES: {
    version: "2026-12-07",
    label: "Alergias e intolerancias para tu profesional",
    text: "La profesional con la que compartes tu nutrición ve la lista de tus alergias e intolerancias (datos de salud, art. 9 RGPD) y le avisa al preparar menús. Solo lo activas tú, aparte del permiso de nutrición, y lo retiras cuando quieras o al quitar ese permiso. Ella no puede cambiarlas.",
  },
  COACH_VIDEO: {
    version: "2026-12-31",
    label: "Vídeos concretos para tu entrenador/a",
    text: "Tu entrenador/a con vínculo directo (nunca tu club) ve el vídeo que elijas, con su fecha y su disciplina, y puede comentarlo. No ve tus otros vídeos ni tus medidas, y la IA no recibe nada. No tiene botón de descarga, pero nadie puede impedir que grabe su pantalla. Cada vídeo se comparte aparte. Lo retiras cuando quieras y deja de verlo al momento; sus comentarios se quedan contigo y puedes borrarlos. Si sale otra persona, pídele permiso antes. Si eres menor de edad, háblalo antes con tu familia.",
  },
  SAFETY: {
    version: "2026-10",
    label: "Contacto de «Entreno sola»",
    text: "Tu contacto recibe un aviso con tu nombre y, si la compartes, tu ubicación, solo si no marcas «llegué» a tiempo.",
  },
} as const;
export type ConsentPurpose = keyof typeof CONSENT_TEXT;

/** Anota un cambio de consentimiento (nunca se borra; la exportación lo incluye). */
export async function recordConsent(userId: string, purpose: ConsentPurpose, granted: boolean, ctx: AuditContext = {}, detail?: string) {
  await prisma.consent.create({ data: { userId, purpose, version: CONSENT_TEXT[purpose].version, granted } });
  await recordEvent(userId, "CONSENT_CHANGED", ctx, `${CONSENT_TEXT[purpose].label}: ${granted ? "concedido" : "retirado"}${detail ? ` (${detail})` : ""}`);
}

/** Último estado de cada finalidad e historial completo. */
export async function consentOverview(userId: string) {
  const rows = await prisma.consent.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 200 });
  const current = Object.fromEntries((Object.keys(CONSENT_TEXT) as ConsentPurpose[]).map((p) => [p, rows.find((r) => r.purpose === p) ?? null]));
  return { current, history: rows };
}

export const RIGHTS = {
  ACCESS: "Acceso (art. 15)",
  RECTIFICATION: "Rectificación (art. 16)",
  ERASURE: "Supresión (art. 17)",
  RESTRICTION: "Limitación del tratamiento (art. 18)",
  PORTABILITY: "Portabilidad (art. 20)",
  OBJECTION: "Oposición (art. 21)",
} as const;
export const privacyRequestSchema = z.object({ right: z.enum(Object.keys(RIGHTS) as [keyof typeof RIGHTS, ...(keyof typeof RIGHTS)[]]), detail: z.string().trim().max(500).nullish() });

/** Deja constancia de un derecho ejercido. Los que la app atiende sola se cierran en el momento. */
export async function logPrivacyRequest(userId: string, right: keyof typeof RIGHTS, detail: string | null, resolved: boolean, ctx: AuditContext = {}) {
  const r = await prisma.privacyRequest.create({ data: { userId, right, detail, resolvedAt: resolved ? new Date() : null }, select: { id: true } });
  await recordEvent(userId, "PRIVACY_REQUEST", ctx, RIGHTS[right]);
  return r;
}

/**
 * Limitación del tratamiento (art. 18): mientras esté activa, nada sale de la cuenta (IA, entrenador,
 * enlaces compartidos, calendario). Los datos se conservan y la persona sigue usando la app.
 */
export async function setRestriction(userId: string, on: boolean, ctx: AuditContext = {}) {
  await prisma.user.update({ where: { id: userId }, data: { processingRestrictedAt: on ? new Date() : null } });
  await logPrivacyRequest(userId, "RESTRICTION", on ? "activada" : "levantada", true, ctx);
}

export async function isRestricted(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { processingRestrictedAt: true } });
  return Boolean(u?.processingRestrictedAt);
}

/** Para los que comparten datos: 403 si la persona ha limitado el tratamiento. */
export async function assertNotRestricted(userId: string, what = "compartir datos") {
  if (await isRestricted(userId)) throw new ApiError(403, `Has limitado el tratamiento de tus datos (Ajustes → Privacidad): no se puede ${what}.`, { code: "restricted" });
}
