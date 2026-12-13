import "server-only";

import { prisma } from "@/lib/prisma";
import { inQuietHours } from "@/lib/push/quiet";
import { notifyOnce } from "@/lib/push/service";
import { readPrefs } from "@/lib/rules/prefs";
import { notFromStrava } from "@/lib/strava/policy";

import { FOLLOW_UP_WINDOW, followUpDue, followUpKey, followUpText, MOMENT_SLUG } from "./session-pain";

type Sender = Parameters<typeof notifyOnce>[3];
const MAX_PER_RUN = 200;

/**
 * v3.8 AT6 · Avisos «¿cómo estás?» una vez por sesión y momento (`NotificationLog.key = session-pain:…`).
 * Solo con `prefs.painFollowUp` activado para ese momento, sesiones propias hechas (no importadas), sin dolor ya anotado
 * en ese momento, con alguna zona activa y sin tratamiento limitado (art. 18). **El silencio se comprueba ANTES de
 * gastar la clave** (como v3.2 Q): en horas de silencio no se envía ni se consume, y la siguiente pasada lo reintenta
 * mientras siga dentro de la ventana. El texto es genérico: ni zonas ni cifras.
 */
export async function runSessionPainFollowUp(now = new Date(), send?: Sender): Promise<number> {
  const earliest = new Date(now.getTime() - FOLLOW_UP_WINDOW.NEXT_DAY.to);
  const sessions = await prisma.trainingSession.findMany({
    where: { status: "COMPLETED", closedAt: { gte: earliest, lte: new Date(now.getTime() - FOLLOW_UP_WINDOW.HOUR.from) }, ...notFromStrava, user: { processingRestrictedAt: null } },
    select: { id: true, userId: true, closedAt: true, user: { select: { athleteProfile: { select: { prefs: true } } } } },
    orderBy: { closedAt: "asc" },
    take: MAX_PER_RUN * 2,
  });
  if (!sessions.length) return 0;
  const ids = sessions.map((s) => s.id);
  const [done, zones] = await Promise.all([
    prisma.sessionPain.findMany({ where: { sessionId: { in: ids }, moment: { in: ["HOUR", "NEXT_DAY"] } }, select: { sessionId: true, moment: true } }),
    prisma.bodyZone.groupBy({ by: ["userId"], where: { userId: { in: [...new Set(sessions.map((s) => s.userId))] } } }),
  ]);
  const answered = new Set(done.map((d) => `${d.sessionId}:${d.moment}`));
  const withZones = new Set(zones.map((z) => z.userId));
  let sent = 0;
  for (const s of sessions) {
    if (sent >= MAX_PER_RUN) break;
    const prefs = readPrefs(s.user.athleteProfile?.prefs);
    const pf = prefs.painFollowUp;
    if (!pf || !withZones.has(s.userId) || !s.closedAt) continue;
    if (inQuietHours(now, prefs.quietHours)) continue; // sin gastar la clave: se reintenta en la siguiente pasada
    for (const moment of ["HOUR", "NEXT_DAY"] as const) {
      if (!(moment === "HOUR" ? pf.hour : pf.nextDay) || answered.has(`${s.id}:${moment}`) || !followUpDue(s.closedAt, moment, now)) continue;
      const url = `/training/${s.id}/dolor?m=${MOMENT_SLUG[moment]}`;
      if (await notifyOnce(s.userId, followUpKey(s.id, moment), followUpText(moment, url), send)) sent++;
    }
  }
  return sent;
}
