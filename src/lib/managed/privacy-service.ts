import "server-only";

import { exportAccount, purgeUserFiles, purgeUserRows } from "@/lib/account/service";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { logPrivacyRequest } from "@/lib/privacy/service";
import { type AuditContext, recordEvent } from "@/lib/security/audit";

import { ownedFicha } from "./portfolio";
import { deleteConfirmOk } from "./rules";

/**
 * v3.11 E11 · Derechos RGPD sobre una ficha sin cuenta, que ejerce la entrenadora EN NOMBRE de la atleta (es la responsable).
 * Funcionan también con la ficha archivada o con el tratamiento limitado: limitar no puede impedir acceder ni borrar.
 * En la actividad de la entrenadora queda el hecho, nunca el alias ni el id de la ficha (el registro sobrevive al borrado).
 */
type Coach = { id: string; role: string };
const staffOnly = (c: Coach) => {
  if (c.role !== "COACH" && c.role !== "ADMIN") throw new ApiError(403, "Solo entrenadoras");
};

/** Arts. 15 y 20: todo lo de la ficha, con la misma exportación que una cuenta (misma lista blanca de terceros y pie de autoría). */
export async function exportFicha(coach: Coach, userId: string, ctx: AuditContext = {}) {
  staffOnly(coach);
  const f = await ownedFicha(coach, userId);
  const [data, planLinks, fees] = await Promise.all([exportAccount(userId), prisma.planShare.findMany({ where: { userId }, select: { createdAt: true, expiresAt: true } }), prisma.managedFee.findMany({ where: { userId }, orderBy: { dueDate: "asc" }, select: { concept: true, amountCents: true, currency: true, dueDate: true, status: true, paidAt: true } })]);
  await recordEvent(coach.id, "DATA_EXPORTED", ctx, "JSON · ficha de una atleta sin cuenta");
  return {
    ...data,
    ficha: { alias: f.alias, birthYear: f.birthYear, category: f.category, discipline: f.discipline, group: f.group, notes: f.notes, consentAt: f.consentAt, archivedAt: f.archivedAt, createdAt: f.createdAt },
    fees, // v3.12 E9
    planLinks, // solo fechas: el hash del token no sirve a nadie
  };
}

/** Art. 17: borra la ficha y todo lo que cuelga de ella (plan, sesiones, menús, notas, papelera, ficheros). No pasa por la papelera. */
export async function deleteFicha(coach: Coach, userId: string, confirm: string, ctx: AuditContext = {}) {
  staffOnly(coach);
  const f = await ownedFicha(coach, userId);
  if (!deleteConfirmOk(f.alias, confirm)) throw new ApiError(400, "Escribe el alias exacto de la ficha para borrarla");
  // v3.13 E10 · Si la atleta la reclama a la vez, gana quien borre antes la fila de la ficha: una cuenta ya reclamada no se borra
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.managedAthlete.deleteMany({ where: { userId, coachId: coach.id } });
    if (!count) throw new ApiError(404, "Ficha no encontrada");
    await purgeUserRows(tx, userId);
  });
  await purgeUserFiles(userId);
  await recordEvent(coach.id, "PRIVACY_REQUEST", ctx, "Supresión (art. 17) · ficha de una atleta sin cuenta");
}

/** Art. 18: con la limitación puesta la ficha solo se conserva (ni planificar, ni ver su plan, ni enlaces). Queda anotado en la propia ficha. */
export async function setFichaRestriction(coach: Coach, userId: string, on: boolean, ctx: AuditContext = {}) {
  staffOnly(coach);
  const f = await ownedFicha(coach, userId);
  if (Boolean(f.user.processingRestrictedAt) === on) return;
  await prisma.user.update({ where: { id: userId }, data: { processingRestrictedAt: on ? new Date() : null } });
  await logPrivacyRequest(userId, "RESTRICTION", on ? "activada por la entrenadora" : "levantada por la entrenadora", true);
  await recordEvent(coach.id, "PRIVACY_REQUEST", ctx, `Limitación (art. 18) ${on ? "activada" : "levantada"} · ficha de una atleta sin cuenta`);
}
