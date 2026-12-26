import "server-only";

import { currentSession } from "@/lib/auth/current";
import type { CoachScope, UserRole } from "@/generated/prisma/enums";
import { ApiError, enforceRateLimit } from "@/lib/api";
import { TERMS_VERSION } from "@/lib/auth/constants";
import { recoveryConsented } from "@/lib/coach/recovery-consent";
import { nutritionConsented } from "@/lib/coach/nutrition-consent";
import { prisma } from "@/lib/prisma";
import { managedGrant } from "@/lib/managed/rules";
import { staffGate } from "@/lib/auth/staff-gate";
import { hasHealthConsent, HEALTH_REQUIRED } from "@/lib/privacy/health-consent";
import { isMutation, mutationLimitExempt, needsHealthConsent, requestContext, secondFactorExempt, termsExempt } from "@/lib/request-context";

export interface CurrentUser {
  id: string;
  role: UserRole;
}

/**
 * Usuaria autenticada de la petición (para Route Handlers y acciones de servidor).
 * En mutaciones exige además las condiciones de uso vigentes aceptadas (salvo rutas exentas).
 *
 * @returns `{ id, role }` de la sesión.
 * @throws {ApiError} 401 sin sesión · 429 si supera `LIMITS.mutation` en una escritura (salvo rutas exentas) · 403 `terms_required` si no ha aceptado las condiciones vigentes · 403 `second_factor` si es ADMIN/COACH sin 2FA pasada la gracia.
 */
export async function requireUser(): Promise<CurrentUser> {
  const session = await currentSession();
  if (!session?.user?.id) throw new ApiError(401, "No autenticado");
  // Las escrituras exigen las condiciones vigentes aceptadas, no solo el layout (que no cubre /api)
  const rc = requestContext.getStore();
  if (rc && isMutation(rc.method) && !termsExempt(rc.path)) {
    rc.termsOk ??= await termsAccepted(session.user.id);
    if (!rc.termsOk) throw new ApiError(403, "Acepta las condiciones de uso para continuar", { code: "terms_required" });
  }
  // v3.0 D (V3-S01): ADMIN/COACH sin 2FA pasada la gracia solo pueden ir a configurarla (cualquier método)
  if (rc && !secondFactorExempt(rc.path)) {
    rc.staffBlocked ??= (await staffGate({ id: session.user.id, role: session.user.role })).kind === "blocked";
    if (rc.staffBlocked) throw new ApiError(403, "Activa la verificación en dos pasos o una llave de acceso para seguir (Ajustes → Seguridad).", { code: "second_factor" });
  }
  // v3.0 R (V3-S09): tope por defecto de escrituras por usuaria (una vez por petición; las rutas con cubo propio lo conservan además)
  if (rc && isMutation(rc.method) && !rc.mutationCounted && !mutationLimitExempt(rc.path)) {
    rc.mutationCounted = true;
    await enforceRateLimit("mutation", session.user.id);
  }
  // v3.15 (art. 9.2.a): nada de salud se guarda sin el consentimiento vigente. La ventana de la app lo pide y reintenta sola.
  if (rc && needsHealthConsent(rc.method, rc.path)) {
    rc.healthOk ??= await hasHealthConsent(session.user.id);
    if (!rc.healthOk) throw new ApiError(403, HEALTH_REQUIRED, { code: "health_consent" });
  }
  return { id: session.user.id, role: session.user.role };
}

async function termsAccepted(userId: string) {
  const last = await prisma.consent.findFirst({ where: { userId, purpose: "TERMS" }, orderBy: { createdAt: "desc" }, select: { version: true, granted: true } });
  return Boolean(last?.granted && last.version === TERMS_VERSION);
}

export interface Grant {
  scopes: CoachScope[];
  canPlan: boolean;
}

/** Une los permisos de varias vías (vínculo 1:1 y clubes): un ámbito vale si alguna vía lo da; escribir, si alguna deja planificar. */
export function mergeGrants(grants: Grant[]): Grant {
  return { scopes: [...new Set(grants.flatMap((g) => g.scopes))], canPlan: grants.some((g) => g.canPlan) };
}

/**
 * Resuelve de qué atleta se leen/escriben datos deportivos.
 *
 * @param user Quien hace la petición.
 * @param athleteId Atleta pedida; vacío o la propia → `user.id`.
 * @param scope Ámbito que se necesita (`LOAD`, `SESSIONS`, `RECOVERY`, `PLANNING`, `REPORTS`).
 * @param mode `write` exige además `canPlan`.
 * @returns El id de atleta sobre el que operar.
 * @throws {ApiError} 403 si no es COACH/ADMIN, no hay vínculo activo, la atleta limitó el tratamiento (art. 18),
 *   falta el ámbito o, al escribir, el permiso de planificación.
 *
 * Reglas:
 * - Sin athleteId (o el propio) → el usuario actual.
 * - Coach/Admin (el ADMIN global no se salta nada) con vínculo ACTIVE (1:1 o por pertenencia a un club, v2.0) → ese atleta, solo para los
 *   ámbitos (`scope`) que el atleta le haya concedido (escritura además exige canPlan).
 *   En un club, el acceso lo da la membresía ACTIVE de la atleta (aceptada por ella) con staff ADMIN/COACH activo.
 * - La limitación del tratamiento (art. 18 RGPD) bloquea siempre, sea cual sea la vía.
 * Nunca se usa para finanzas, nutrición ni estudio: esos datos son privados.
 */
export async function resolveAthleteId(
  user: CurrentUser,
  athleteId: string | null | undefined,
  scope: CoachScope,
  mode: "read" | "write" = "read",
): Promise<string> {
  if (!athleteId || athleteId === user.id) return user.id;
  // El ADMIN global no es un acceso libre a datos deportivos: pasa por el mismo vínculo, ámbito y art. 18 que una entrenadora.
  if (user.role !== "COACH" && user.role !== "ADMIN") throw new ApiError(403, "Sin permiso sobre este atleta");
  const [link, memberships, athlete] = await Promise.all([
    prisma.coachAthlete.findUnique({ where: { coachId_athleteId: { coachId: user.id, athleteId } } }),
    prisma.orgMember.findMany({
      where: {
        userId: athleteId,
        role: "ATHLETE",
        status: "ACTIVE",
        org: { members: { some: { userId: user.id, role: { in: ["ADMIN", "COACH"] }, status: "ACTIVE" } } },
      },
      select: { scopes: true, canPlan: true },
    }),
    prisma.user.findUnique({ where: { id: athleteId }, select: { processingRestrictedAt: true, managedById: true, managedProfile: { select: { archivedAt: true } } } }),
  ]);
  // v3.3 E2 · Ficha gestionada (atleta sin cuenta): la entrenadora que la lleva tiene permiso implícito (sin RECOVERY; archivada = solo lectura)
  const managed = athlete?.managedById === user.id ? [managedGrant(athlete.managedProfile?.archivedAt)] : [];
  const grants: Grant[] = [...(link?.status === "ACTIVE" ? [link] : []), ...memberships, ...managed];
  if (!grants.length) throw new ApiError(403, "Sin vínculo activo con este atleta");
  // v1.7 · Limitación del tratamiento (art. 18): el entrenador deja de ver nada mientras dure
  if (athlete?.processingRestrictedAt) throw new ApiError(403, "El atleta ha limitado el tratamiento de sus datos");
  const grant = mergeGrants(grants);
  // Recuperación y lesiones es salud (art. 9): el ámbito solo vale con el consentimiento expreso de la atleta (`COACH_RECOVERY`)
  if (grant.scopes.includes("RECOVERY") && !(await recoveryConsented([athleteId])).has(athleteId)) {
    grant.scopes = grant.scopes.filter((x) => x !== "RECOVERY");
  }
  // v3.6 NC12 · Nutrición: el ámbito solo vale con el consentimiento expreso de la atleta (`COACH_NUTRITION`)
  if (grant.scopes.includes("NUTRITION") && !(await nutritionConsented([athleteId])).has(athleteId)) {
    grant.scopes = grant.scopes.filter((x) => x !== "NUTRITION");
  }
  if (!grant.scopes.includes(scope)) throw new ApiError(403, `El atleta no te ha dado acceso a: ${SCOPE_LABEL[scope]}`);
  if (mode === "write" && !grant.canPlan) throw new ApiError(403, "El atleta no te ha dado permiso de planificación");
  return athleteId;
}

/**
 * `resolveAthleteId` para muchas atletas a la vez (panel del club): mismas reglas (vínculo 1:1 ACTIVE + membresías ACTIVE de club con
 * staff ADMIN/COACH activo, art. 18 bloqueante, ADMIN global sin atajos) en 3 consultas, sea cual sea el número de atletas.
 * Devuelve los ámbitos de lectura de cada una; las que no aparecen o salen vacías no se pueden leer.
 */
export async function readableScopes(user: CurrentUser, athleteIds: string[]): Promise<Map<string, Set<CoachScope>>> {
  const out = new Map<string, Set<CoachScope>>();
  const others = athleteIds.filter((id) => id !== user.id);
  if (athleteIds.includes(user.id)) out.set(user.id, new Set(Object.keys(SCOPE_LABEL) as CoachScope[]));
  if ((user.role !== "COACH" && user.role !== "ADMIN") || !others.length) return out;
  const [links, memberships, restricted] = await Promise.all([
    prisma.coachAthlete.findMany({ where: { coachId: user.id, athleteId: { in: others }, status: "ACTIVE" }, select: { athleteId: true, scopes: true, canPlan: true } }),
    prisma.orgMember.findMany({
      where: {
        userId: { in: others },
        role: "ATHLETE",
        status: "ACTIVE",
        org: { members: { some: { userId: user.id, role: { in: ["ADMIN", "COACH"] }, status: "ACTIVE" } } },
      },
      select: { userId: true, scopes: true, canPlan: true },
    }),
    prisma.user.findMany({ where: { id: { in: others } }, select: { id: true, processingRestrictedAt: true, managedById: true, managedProfile: { select: { archivedAt: true } } } }),
  ]);
  const blocked = new Set(restricted.filter((r) => r.processingRestrictedAt).map((r) => r.id));
  const grants = new Map<string, Grant[]>();
  for (const l of links) grants.set(l.athleteId, [...(grants.get(l.athleteId) ?? []), l]);
  for (const m of memberships) grants.set(m.userId, [...(grants.get(m.userId) ?? []), m]);
  // v3.3 E2 · fichas gestionadas de esta entrenadora (permiso implícito, sin RECOVERY)
  for (const r of restricted) if (r.managedById === user.id) grants.set(r.id, [...(grants.get(r.id) ?? []), managedGrant(r.managedProfile?.archivedAt)]);
  const merged = new Map<string, Grant>();
  for (const [id, g] of grants) if (!blocked.has(id)) merged.set(id, mergeGrants(g));
  const needsConsent = [...merged].filter(([, g]) => g.scopes.includes("RECOVERY")).map(([id]) => id);
  const [consented, nutrition] = await Promise.all([recoveryConsented(needsConsent), nutritionConsented([...merged].filter(([, g]) => g.scopes.includes("NUTRITION")).map(([id]) => id))]);
  for (const [id, g] of merged) {
    // Salud (RECOVERY) y nutrición (NUTRITION, v3.6 NC12) solo con su consentimiento expreso
    out.set(id, new Set(g.scopes.filter((x) => (x !== "RECOVERY" || consented.has(id)) && (x !== "NUTRITION" || nutrition.has(id)))));
  }
  return out;
}

export const SCOPE_LABEL: Record<CoachScope, string> = {
  LOAD: "carga y marcas",
  SESSIONS: "sesiones",
  RECOVERY: "recuperación y lesiones",
  PLANNING: "planificación",
  REPORTS: "informes del coach IA",
  NUTRITION: "nutrición (diario, objetivos e informe)",
};
