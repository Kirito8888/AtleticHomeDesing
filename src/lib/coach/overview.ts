import "server-only";

import { type CurrentUser, resolveAthleteId } from "@/lib/auth/session";
import { addDays, today } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { notFromStrava } from "@/lib/strava/policy";

/**
 * v2.2 · Lo que la entrenadora ve de sus atletas (permiso de sesiones). Aquí vive el filtro de Strava
 * (sus condiciones de API: no se muestra a otras personas) para que las páginas solo pinten.
 */
export async function coachOverview(user: CurrentUser) {
  const [links, fichas] = await Promise.all([
    prisma.coachAthlete.findMany({
      // v1.7: sin atletas que hayan limitado el tratamiento de sus datos (art. 18 RGPD)
      where: { coachId: user.id, status: "ACTIVE", scopes: { has: "SESSIONS" }, athlete: { processingRestrictedAt: null } },
      include: { athlete: { select: { id: true, name: true, email: true } } },
    }),
    // v3.12 E6 · sus fichas sin cuenta (en marcha y sin art. 18) entran en la comparativa
    prisma.managedAthlete.findMany({ where: { coachId: user.id, archivedAt: null, user: { processingRestrictedAt: null } }, orderBy: { alias: "asc" }, select: { userId: true, alias: true } }),
  ]);
  const now = today();
  const ids = links.map((l) => l.athleteId);
  const fichaIds = fichas.map((f) => f.userId);
  const [all, counts, fichaMarks] = await Promise.all([
    prisma.trainingSession.findMany({
      where: { userId: { in: [...ids, ...fichaIds] }, date: { gte: addDays(now, -30), lte: addDays(now, 7) }, ...notFromStrava },
      orderBy: { date: "desc" },
      select: { id: true, userId: true, date: true, title: true, type: true, status: true, sessionRpe: true, tss: true, durationSec: true, technical: { select: { bestMarkM: true } } },
    }),
    prisma.sessionComment.groupBy({ by: ["sessionId"], where: { athleteId: { in: ids } }, _count: { _all: true } }),
    fichaIds.length
      ? prisma.personalRecord.findMany({ where: { userId: { in: fichaIds }, kind: "TECHNICAL_MARK", achievedOn: { gte: addDays(now, -30), lte: now } }, select: { userId: true, achievedOn: true, value: true } })
      : [],
  ]);
  const isFicha = new Set(fichaIds);
  return { links, sessions: all.filter((s) => !isFicha.has(s.userId)), counts, now, fichas, fichaSessions: all.filter((s) => isFicha.has(s.userId)), fichaMarks };
}

/** Sesión de una atleta para su entrenadora; `null` si no existe o es de Strava. */
export async function coachSessionDetail(user: CurrentUser, id: string, athleteId: string) {
  const athlete = await resolveAthleteId(user, athleteId, "SESSIONS");
  const session = await prisma.trainingSession.findFirst({
    where: { id, userId: athlete, ...notFromStrava },
    include: {
      technical: { select: { event: true, implementWeightG: true, bestMarkM: true, attempts: { select: { markM: true, isFoul: true }, orderBy: { order: "asc" } } } },
      strength: { include: { sets: { orderBy: { order: "asc" }, include: { exercise: { select: { name: true } } } } } },
    },
  });
  return session ? { athlete, session } : null;
}
