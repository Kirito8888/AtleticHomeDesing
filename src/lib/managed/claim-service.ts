import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { purgeUserFiles, purgeUserRows } from "@/lib/account/service";
import { ApiError } from "@/lib/api";
import { publicUrl } from "@/lib/auth/access";
import { TERMS_VERSION } from "@/lib/auth/constants";
import { hashPassword } from "@/lib/auth/password";
import { registerSchema } from "@/lib/auth/users";
import { isoDate } from "@/lib/date-schema";
import { dateOnly, toIsoDay, today } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { CONSENT_TEXT, type ConsentPurpose, logPrivacyRequest } from "@/lib/privacy/service";
import { sendToUser } from "@/lib/push/service";
import { type AuditContext, recordEvent } from "@/lib/security/audit";
import { hashShareToken, isShareToken, newShareToken } from "@/lib/security/share-token";

import { ageOn, CLAIM_DAYS, CLAIM_INVALID, CLAIM_SCOPES, type ClaimPreview } from "./claim";
import { ownedFicha } from "./portfolio";
import { isManagedEmail, MIN_AGE } from "./rules";

/**
 * v3.13 E10 · La atleta reclama su ficha: con un enlace de un solo uso crea su cuenta, hereda (o borra) el histórico y decide qué
 * ve su entrenadora. **El enlace vale aunque el registro esté cerrado, pero solo para esa ficha y siempre con rol ATHLETE.**
 * El token (32 bytes; en la BD, su SHA-256) viaja en el fragmento `#` y en el cuerpo, nunca en la URL que ve el servidor.
 */
type Coach = { id: string; role: string };

export const createClaimSchema = z.object({ days: z.number().int().min(1).max(CLAIM_DAYS.max).default(CLAIM_DAYS.default) }).strict();

export const claimSchema = registerSchema
  .extend({
    token: z.string().max(100),
    birthDate: isoDate,
    /** `erase` = no se hereda nada: ni planes, ni sesiones, ni marcas. */
    history: z.enum(["keep", "erase"]),
    scopes: z.array(z.enum(CLAIM_SCOPES.map((s) => s.value) as [string, ...string[]])).max(CLAIM_SCOPES.length),
    canPlan: z.boolean(),
    recoveryConsent: z.boolean(),
    nutritionConsent: z.boolean(),
    terms: z.literal(true, { error: "Hay que aceptar las condiciones de uso y la política de privacidad" }),
  })
  .strict();
export type ClaimInput = z.infer<typeof claimSchema>;

/** Crea el enlace (sustituye al anterior de esa ficha). El token solo se devuelve aquí. */
export async function createClaim(coach: Coach, fichaId: string, input: z.infer<typeof createClaimSchema>, ctx: AuditContext = {}, now = new Date()) {
  if (coach.role !== "COACH" && coach.role !== "ADMIN") throw new ApiError(403, "Solo entrenadoras");
  const f = await ownedFicha(coach, fichaId);
  if (f.user.processingRestrictedAt) throw new ApiError(403, "El tratamiento de esta ficha está limitado (art. 18)");
  if (f.archivedAt) throw new ApiError(403, "La ficha está archivada: reactívala para invitar a la atleta");
  // Las cuentas demo caducan y se borran con sus fichas: de ellas no puede salir una cuenta real
  const me = await prisma.user.findUnique({ where: { id: coach.id }, select: { demoExpiresAt: true } });
  if (me?.demoExpiresAt) throw new ApiError(403, "Las cuentas de demostración no pueden invitar");
  const { token, hash } = newShareToken();
  const data = { tokenHash: hash, expiresAt: new Date(now.getTime() + input.days * 864e5), createdAt: now };
  await prisma.managedClaim.upsert({ where: { userId: fichaId }, create: { userId: fichaId, ...data }, update: data });
  await recordEvent(coach.id, "INVITATION_CREATED", ctx, `Para que una atleta sin cuenta reclame su ficha · ${input.days} días`);
  return { url: publicUrl(`/reclamar#${token}`), expiresAt: data.expiresAt };
}

/** Enlace vigente de la ficha (sin token: no se puede recuperar). */
export async function activeClaim(coach: Coach, fichaId: string, now = new Date()) {
  await ownedFicha(coach, fichaId);
  return prisma.managedClaim.findFirst({ where: { userId: fichaId, expiresAt: { gt: now } }, select: { createdAt: true, expiresAt: true } });
}

/** Anular funciona siempre, también con la ficha archivada o limitada. */
export async function revokeClaim(coach: Coach, fichaId: string) {
  await ownedFicha(coach, fichaId);
  const { count } = await prisma.managedClaim.deleteMany({ where: { userId: fichaId } });
  if (!count) throw new ApiError(404, "No hay ningún enlace que anular");
}

/** Ficha de un token vigente o `null`; quien llama responde lo mismo en todos los casos. */
async function openClaim(db: Prisma.TransactionClient, token: string, now: Date) {
  if (!isShareToken(token)) return null;
  const c = await db.managedClaim.findUnique({
    where: { tokenHash: hashShareToken(token) },
    select: { id: true, userId: true, expiresAt: true, user: { select: { managedById: true, processingRestrictedAt: true, managedProfile: { select: { alias: true, archivedAt: true, coach: { select: { id: true, name: true, role: true, suspendedAt: true } } } } } } },
  });
  const p = c?.user.managedProfile;
  if (!c || !p || c.expiresAt <= now || !c.user.managedById || c.user.processingRestrictedAt || p.archivedAt) return null;
  if (p.coach.suspendedAt || (p.coach.role !== "COACH" && p.coach.role !== "ADMIN")) return null;
  return { id: c.id, fichaId: c.userId, expiresAt: c.expiresAt, alias: p.alias, coach: p.coach };
}

/** Qué hay detrás del enlace, antes de decidir: solo recuentos y quién invita (ni alias, ni notas, ni contenido). No lo gasta. */
export async function previewClaim(token: string, now = new Date()): Promise<ClaimPreview | null> {
  const c = await openClaim(prisma, token, now);
  if (!c) return null;
  const where = { userId: c.fichaId };
  const [sessions, plans, marks, tests] = await Promise.all([prisma.trainingSession.count({ where }), prisma.planMeso.count({ where }), prisma.personalRecord.count({ where }), prisma.testResult.count({ where })]);
  return { coach: c.coach.name ?? "Tu entrenadora", expiresAt: toIsoDay(c.expiresAt), sessions, plans, marks, tests };
}

/**
 * Convierte la ficha en la cuenta de la atleta. Todo en una transacción: o hay cuenta, vínculo y consentimientos, o no cambia nada
 * (y el enlace sigue valiendo).
 * - `keep`: el mismo `User` deja de ser gestionado, así que hereda planes, sesiones y marcas.
 * - `erase`: cuenta nueva y borrado completo de la ficha (el mismo que el del art. 17), para que no pueda quedar nada olvidado.
 * En los dos casos se borran las notas de la ficha y los enlaces del plan, y las cuotas quedan en la contabilidad de la entrenadora.
 */
export async function claimFicha(input: ClaimInput, ctx: AuditContext = {}, now = new Date()): Promise<{ userId: string; email: string }> {
  const age = ageOn(input.birthDate, toIsoDay(today()));
  if (age < MIN_AGE) throw new ApiError(400, `Para tener cuenta hay que haber cumplido ${MIN_AGE} años`);
  if (age > 120) throw new ApiError(400, "Revisa la fecha de nacimiento");
  if (isManagedEmail(input.email)) throw new ApiError(400, "Email no válido");
  const scopes = CLAIM_SCOPES.filter((s) => input.scopes.includes(s.value));
  // Salud: marcar el ámbito no basta; hace falta su consentimiento aparte (art. 9.2.a)
  if (scopes.some((s) => s.health && !input[s.health])) throw new ApiError(400, "Para compartir recuperación o nutrición tienes que confirmarlo aparte");
  if (!(await openClaim(prisma, input.token, now))) throw new ApiError(404, CLAIM_INVALID);
  const passwordHash = await hashPassword(input.password); // fuera de la transacción: es lento a propósito

  const has = (v: string) => scopes.some((s) => s.value === v);
  const purposes: ConsentPurpose[] = ["COACH", ...(has("RECOVERY") ? (["COACH_RECOVERY"] as const) : []), ...(has("NUTRITION") ? (["COACH_NUTRITION"] as const) : [])];
  let done: { userId: string; fichaId: string; coachId: string };
  try {
    done = await prisma.$transaction(
      async (tx) => {
        const c = await openClaim(tx, input.token, now);
        // Un solo uso: quien borra la fila se queda el enlace. Borrar también la ficha la cierra frente a un borrado o archivado simultáneo.
        if (!c || !(await tx.managedClaim.deleteMany({ where: { id: c.id } })).count) throw new ApiError(404, CLAIM_INVALID);
        if (!(await tx.managedAthlete.deleteMany({ where: { userId: c.fichaId, archivedAt: null } })).count) throw new ApiError(404, CLAIM_INVALID);
        const account = { name: input.name, email: input.email, passwordHash };
        const birthDate = dateOnly(input.birthDate);
        let userId = c.fichaId;
        if (input.history === "keep") {
          await tx.user.update({ where: { id: userId }, data: { ...account, role: "ATHLETE", managedById: null, sessionVersion: { increment: 1 } } });
          await tx.athleteProfile.upsert({ where: { userId }, create: { userId, birthDate }, update: { birthDate } });
          await tx.planShare.deleteMany({ where: { userId } });
        } else {
          userId = (await tx.user.create({ data: { ...account, role: "ATHLETE", athleteProfile: { create: { birthDate } } }, select: { id: true } })).id;
        }
        await tx.managedFee.updateMany({ where: { userId: c.fichaId }, data: { userId, claimedAlias: c.alias } });
        if (input.history === "erase") await purgeUserRows(tx, c.fichaId);
        await tx.coachAthlete.create({ data: { coachId: c.coach.id, athleteId: userId, status: "ACTIVE", canPlan: input.canPlan, scopes: scopes.map((s) => s.value), acceptedAt: now } });
        await tx.consent.createMany({
          data: [...(["TERMS", "PRIVACY"] as const).map((purpose) => ({ userId, purpose, version: TERMS_VERSION, granted: true })), ...purposes.map((purpose) => ({ userId, purpose, version: CONSENT_TEXT[purpose].version, granted: true }))],
        });
        return { userId, fichaId: c.fichaId, coachId: c.coach.id };
      },
      { timeout: 30_000 },
    );
  } catch (err) {
    // Mensaje neutro: no confirma que ese email tenga cuenta
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new ApiError(409, "No se pudo crear la cuenta con ese email. Usa otro.");
    throw err;
  }
  if (input.history === "erase") {
    await purgeUserFiles(done.fichaId);
    await logPrivacyRequest(done.userId, "ERASURE", "histórico de la ficha borrado al crear la cuenta", true, ctx);
  }
  await recordEvent(done.userId, "TERMS_ACCEPTED", ctx, `condiciones ${TERMS_VERSION}`);
  await recordEvent(done.userId, "COACH_SCOPES_CHANGED", ctx, scopes.map((s) => s.value).join(", ") || "ninguno");
  for (const p of purposes) await recordEvent(done.userId, "CONSENT_CHANGED", ctx, `${CONSENT_TEXT[p].label}: concedido`);
  // La entrenadora se entera al momento: es la forma de detectar que el enlace lo ha usado otra persona
  void sendToUser(done.coachId, { title: "Atlenza", body: "Una atleta ha creado su cuenta con tu enlace y su ficha ya es suya. Confirma con ella que ha sido ella.", url: "/coach/athletes", tag: "ficha-claimed" }).catch(() => undefined);
  return { userId: done.userId, email: input.email };
}
