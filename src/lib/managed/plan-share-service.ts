import "server-only";

import { z } from "zod";

import { dayView } from "@/lib/ai-plan/day-view";
import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { addDays, toIsoDay, today } from "@/lib/dates";
import { SESSION_TYPE_LABEL } from "@/lib/format";
import { buildIcs } from "@/lib/planning/ics";
import { isActiveVariant } from "@/lib/planning/plan-import/rules";
import type { ParsedWeek } from "@/lib/planning/plan-import/types";
import { prisma } from "@/lib/prisma";
import { type AuditContext, recordEvent } from "@/lib/security/audit";
import { hashShareToken, isShareToken, newShareToken } from "@/lib/security/share-token";
import { notFromStrava } from "@/lib/strava/policy";
import { annotateKg } from "@/lib/training/plan-to-form";
import { rmContext } from "@/lib/training/rm-service";

import { type FichaPlan, renderFichaPlanHtml } from "./plan-html";
import { planTarget } from "./plan-target";
import { ownedFicha } from "./portfolio";
import { SHARE_DAYS } from "./share-days";

/**
 * v3.11 E5 · Entrega del plan a una atleta sin cuenta: PDF/impresión, enlace público de solo lectura y `.ics`.
 * El secreto es un token de 32 bytes (en la BD, solo su SHA-256); caduca, se revoca borrándolo y deja de valer con la ficha
 * archivada, limitada (art. 18) o borrada. Solo fichas: una atleta con cuenta ya ve su plan. Solo bloques ACTIVOS y vigentes.
 */
const MAX_ACTIVE = 5;
export const createShareSchema = z.object({ days: z.number().int().min(1).max(SHARE_DAYS.max).default(SHARE_DAYS.default) }).strict();

type Section = { title: string | null; text: string };

/** Solo una ficha propia (404 si no). `write` exige además que no esté archivada. */
async function target(coach: CurrentUser, fichaId: string, mode: "read" | "write") {
  await ownedFicha(coach, fichaId); // también con el id propio: la entrenadora no es una ficha
  return planTarget(coach, fichaId, mode);
}

/** Bloques activos que no han terminado, con la versión elegida, el afinamiento y los kg de la RM de la ficha. */
export async function fichaPlan(userId: string, alias: string): Promise<FichaPlan> {
  const now = today();
  const [mesos, comps, rm] = await Promise.all([
    prisma.planMeso.findMany({ where: { userId, status: "ACTIVE", endDate: { gte: now } }, orderBy: { startDate: "asc" }, include: { days: { orderBy: [{ date: "asc" }, { relDay: "asc" }, { key: "asc" }] } } }),
    prisma.calendarEvent.findMany({ where: { userId, type: "COMPETITION", startAt: { gte: now } }, orderBy: { startAt: "asc" }, take: 20, select: { title: true, startAt: true } }),
    rmContext(userId),
  ]);
  return {
    alias,
    today: toIsoDay(now),
    competitions: comps.map((c) => ({ date: toIsoDay(c.startAt), title: c.title })),
    mesos: mesos.map((m) => {
      const days = m.days
        .filter((d) => isActiveVariant(d.variant, m.variant))
        .map((d) => {
          const date = d.date ?? (d.relDay != null && m.anchorDate ? addDays(m.anchorDate, d.relDay) : null);
          return { week: d.week, date: date ? toIsoDay(date) : null, title: d.title, durationMin: d.durationMin, competition: d.competition, blocks: annotateKg(dayView(d).blocks, rm.rms, rm.aliases, rm.step, rm.round) };
        });
      const info = (m.weeks as ParsedWeek[]).filter((w) => isActiveVariant(w.variant, m.variant));
      return {
        code: m.code,
        name: m.name,
        start: toIsoDay(m.startDate),
        end: toIsoDay(m.endDate),
        intro: (m.intro as Section[] | null) ?? [],
        annexes: (m.annexes as Section[] | null) ?? [],
        weeks: [...new Set(days.map((d) => d.week))].map((n) => {
          const w = info.find((x) => x.number === n);
          return { label: [n == null ? "Días" : `Semana ${n}`, w?.title].filter(Boolean).join(" · "), text: w?.text ?? "", days: days.filter((d) => d.week === n) };
        }),
      };
    }),
  };
}

/** HTML para imprimir o convertir en PDF (todo desplegado). Archivada = se puede; limitada = no. */
export async function fichaPlanPrintHtml(coach: CurrentUser, fichaId: string) {
  const f = await ownedFicha(coach, fichaId);
  await target(coach, fichaId, "read");
  return renderFichaPlanHtml(await fichaPlan(fichaId, f.alias), { print: true });
}

/** Crea el enlace. El token solo se devuelve aquí. */
export async function createPlanShare(coach: CurrentUser, fichaId: string, input: z.infer<typeof createShareSchema>, ctx: AuditContext = {}, now = new Date()) {
  const userId = await target(coach, fichaId, "write");
  if ((await prisma.planShare.count({ where: { userId, expiresAt: { gt: now } } })) >= MAX_ACTIVE) throw new ApiError(409, `Ya hay ${MAX_ACTIVE} enlaces activos en esta ficha: revoca alguno`);
  const { token, hash } = newShareToken();
  const expiresAt = new Date(now.getTime() + input.days * 864e5);
  const { id } = await prisma.planShare.create({ data: { userId, tokenHash: hash, expiresAt }, select: { id: true } });
  await recordEvent(coach.id, "SHARE_LINK_CREATED", ctx, `Plan de una atleta sin cuenta · ${input.days} días`);
  return { id, token, expiresAt };
}

/** Enlaces vigentes (sin token: no se puede recuperar). */
export async function listPlanShares(coach: CurrentUser, fichaId: string, now = new Date()) {
  const userId = await target(coach, fichaId, "read");
  return prisma.planShare.findMany({ where: { userId, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, expiresAt: true } });
}

/** Revocar funciona siempre, también con la ficha archivada o limitada: cerrar un enlace nunca puede quedar bloqueado. */
export async function revokePlanShare(coach: CurrentUser, fichaId: string, linkId: string) {
  await ownedFicha(coach, fichaId);
  const { count } = await prisma.planShare.deleteMany({ where: { id: linkId, userId: fichaId } });
  if (!count) throw new ApiError(404, "Enlace no encontrado");
}

/** Ficha del token o `null` (inexistente, caducado, archivada, limitada): quien llama responde lo mismo en todos los casos. */
async function openShare(token: string, now: Date) {
  if (!isShareToken(token)) return null;
  const s = await prisma.planShare.findUnique({ where: { tokenHash: hashShareToken(token) }, select: { userId: true, expiresAt: true, user: { select: { processingRestrictedAt: true, managedProfile: { select: { alias: true, archivedAt: true } } } } } });
  if (!s || s.expiresAt <= now || s.user.processingRestrictedAt || !s.user.managedProfile || s.user.managedProfile.archivedAt) return null;
  return { userId: s.userId, alias: s.user.managedProfile.alias, expiresAt: s.expiresAt };
}

export async function sharedPlanHtml(token: string, now = new Date()): Promise<string | null> {
  const s = await openShare(token, now);
  return s ? renderFichaPlanHtml(await fichaPlan(s.userId, s.alias), { print: false, icsHref: `${token}/ics`, expires: toIsoDay(s.expiresAt) }) : null;
}

/** «(versión suave)» puede delatar un motivo de salud: fuera, igual que en el calendario propio. */
const cleanTitle = (t: string) => t.replace(/\s*\(versión suave\)\s*/gi, " ").trim();

/** Calendario: solo títulos, fechas y lugar de la competición. Ni alias, ni notas, ni salud; con pie de autoría (`buildIcs`). */
export async function sharedPlanIcs(token: string, now = new Date()): Promise<string | null> {
  const s = await openShare(token, now);
  if (!s) return null;
  const day = today();
  const range = { gte: addDays(day, -7), lte: addDays(day, 400) };
  const [sessions, comps] = await Promise.all([
    prisma.trainingSession.findMany({ where: { userId: s.userId, date: range, status: { not: "SKIPPED" }, ...notFromStrava }, select: { id: true, date: true, title: true, type: true }, orderBy: { date: "asc" }, take: 1000 }),
    prisma.calendarEvent.findMany({ where: { userId: s.userId, type: "COMPETITION", startAt: range }, select: { id: true, title: true, startAt: true, endAt: true, allDay: true, location: true }, take: 200 }),
  ]);
  return buildIcs("Plan de entrenamiento", [
    ...sessions.map((x) => ({ uid: `s-${x.id}`, title: cleanTitle(x.title ?? SESSION_TYPE_LABEL[x.type] ?? "Entreno"), start: x.date, allDay: true })),
    ...comps.map((e) => ({ uid: `e-${e.id}`, title: e.title, start: e.startAt, end: e.endAt, allDay: e.allDay, location: e.location })),
  ]);
}
