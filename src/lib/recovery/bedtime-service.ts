import "server-only";

import { addDays, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import type { Prefs } from "@/lib/rules/prefs";

import { bedtime } from "./bedtime";
import { sleepDebt } from "./wellness";

/** Recomendación de esta noche para la dueña; `null` si no ha puesto su hora de levantarse. */
export async function bedtimeTonight(userId: string, prefs: Prefs, timeZone = "Europe/Madrid") {
  if (!prefs.bedtime.wake) return null;
  const now = today(timeZone);
  const tomorrow = addDays(now, 1);
  const [nights, sessions, events] = await Promise.all([
    prisma.recoveryMetrics.findMany({ where: { userId, date: { gte: addDays(now, -6), lte: now } }, select: { date: true, sleepHours: true } }),
    prisma.trainingSession.findMany({ where: { userId, date: tomorrow, status: "PLANNED" }, select: { startedAt: true, sessionRpe: true, durationSec: true } }),
    // Margen de un día a cada lado: la fecha local se filtra abajo.
    prisma.calendarEvent.findMany({ where: { userId, type: "COMPETITION", startAt: { gte: now, lt: addDays(tomorrow, 2) } }, select: { startAt: true, allDay: true } }),
  ]);
  const local = (d: Date) => {
    const p = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(d);
    return { day: p.slice(0, 10), time: p.slice(11, 16) };
  };
  const day = toIsoDay(tomorrow);
  const competitions = events.filter((e) => (e.allDay ? toIsoDay(e.startAt) : local(e.startAt).day) === day);
  const starts = [...sessions.flatMap((s) => (s.startedAt ? [local(s.startedAt).time] : [])), ...competitions.flatMap((e) => (e.allDay ? [] : [local(e.startAt).time]))].sort();
  const hard = competitions.length > 0 || sessions.some((s) => (s.sessionRpe ?? 0) >= prefs.highLoadRpe || (s.durationSec ?? 0) >= prefs.longRunMinMin * 60);
  const debt = sleepDebt(nights.map((n) => ({ date: toIsoDay(n.date), sleepHours: n.sleepHours })), toIsoDay(now), prefs.sleepTargetH);
  const r = bedtime(prefs.bedtime, { targetH: prefs.sleepTargetH, debtH: debt.nights ? debt.debtH : null, firstStart: starts[0] ?? null, hard });
  return r && { ...r, sessionsTomorrow: sessions.length + competitions.length };
}
