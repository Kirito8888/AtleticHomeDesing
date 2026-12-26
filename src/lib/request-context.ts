import "server-only";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

/** Petición de /api en curso (la fija `route()`): permite que `requireUser` sepa si es una escritura y memorice la consulta de condiciones. */
export interface RequestContext {
  method: string;
  path: string;
  /** Id de la petición (el `x-request-id` entrante si es sensato, si no uno aleatorio). */
  reqId: string;
  termsOk?: boolean;
  /** v3.15 · consentimiento de salud ya comprobado en esta petición. */
  healthOk?: boolean;
  /** v3.0 D · resultado memorizado de la puerta de 2FA para ADMIN/COACH. */
  staffBlocked?: boolean;
  /** v3.0 R · el tope de escrituras ya se contó en esta petición (una vez aunque `requireUser` se llame varias). */
  mutationCounted?: boolean;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const isMutation = (method: string) => ["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase());

/** Escrituras que no exigen condiciones aceptadas: aceptarlas y ejercer derechos (exportar, borrar, privacidad, cerrar sesiones, contraseña). */
const TERMS_EXEMPT = ["/api/account/terms", "/api/account/export", "/api/account/privacy", "/api/account/health-consent", "/api/account/sessions", "/api/account/password"];

export const termsExempt = (path: string) => path === "/api/account" || TERMS_EXEMPT.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * v3.15 · Rutas donde guardar es guardar salud (art. 9): exigen el consentimiento vigente. Va por prefijo a propósito: una ruta nueva bajo
 * `/api/recovery` o `/api/health` queda cubierta sin tocar nada. Borrar siempre se puede.
 */
const HEALTH_WRITES = ["/api/recovery", "/api/health", "/api/nutrition/allergies", "/api/nutrition/sweat", "/api/nutrition/weight-goal"];
/** Protocolos de fisio: plantillas de ejercicios que escribe la profesional, no datos de una persona. */
const HEALTH_FREE = ["/api/recovery/physio"];
const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));
export const needsHealthConsent = (method: string, path: string) =>
  ["POST", "PUT", "PATCH"].includes(method.toUpperCase()) && ((under(path, HEALTH_WRITES) && !under(path, HEALTH_FREE)) || /^\/api\/training\/sessions\/[^/]+\/pain$/.test(path));

/** Id de petición: se acepta el de fuera solo si tiene forma de id (evita inyectar texto en el log). */
export const makeRequestId = (incoming?: string | null): string => (incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : randomUUID());

/** v3.0 D · Rutas que una cuenta ADMIN/COACH bloqueada por falta de 2FA sí puede usar: configurarla y ejercer derechos. */
const SECOND_FACTOR_EXEMPT = ["/api/account/2fa", "/api/account/passkeys", "/api/passkeys"];

export const secondFactorExempt = (path: string) => termsExempt(path) || SECOND_FACTOR_EXEMPT.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * v3.0 R (V3-S09) · Escrituras fuera del tope por defecto por usuaria (`LIMITS.mutation`). Lista cerrada y justificada:
 * las mismas que la puerta de 2FA (ejercer derechos RGPD, cerrar sesiones, contraseña, configurar 2FA y llaves): una cuenta
 * con límite agotado no debe quedar sin poder exportar, borrar sus datos o asegurar su acceso, y las sensibles ya tienen cubo propio.
 */
export const mutationLimitExempt = (path: string) => secondFactorExempt(path);
