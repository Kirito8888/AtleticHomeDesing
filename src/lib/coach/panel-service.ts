import "server-only";

import { addDays, localDay, toIsoDay, today } from "@/lib/dates";
import type { PortfolioRow } from "@/lib/managed/portfolio";
import { prisma } from "@/lib/prisma";

import { COMPETITION_DAYS, endingPlans, jointCalendar, silentFichas, withoutPlan } from "./panel";

/**
 * v3.12 E8 · Panel de la entrenadora a partir de su cartera (`portfolio`, que ya aplica vínculo, ámbitos y art. 18). Las
 * competiciones de una cuenta solo salen si comparte la planificación; de cada una, solo título y día.
 */
export async function coachPanel(rows: PortfolioRow[], noLogDays: number | null) {
  const now = today();
  const todayIso = toIsoDay(now);
  const open = rows.filter((r) => !r.archived && !r.restricted);
  const planners = open.filter((r) => r.plan !== null);
  const fichaIds = noLogDays ? open.filter((r) => r.kind === "ficha").map((r) => r.id) : [];
  const [events, sessions, marks, tests, since] = await Promise.all([
    planners.length
      ? prisma.calendarEvent.findMany({ where: { userId: { in: planners.map((r) => r.id) }, type: "COMPETITION", startAt: { gte: now, lt: addDays(now, COMPETITION_DAYS + 1) } }, orderBy: { startAt: "asc" }, select: { userId: true, title: true, startAt: true } })
      : [],
    // «registro» = algo anotado por la entrenadora: sin plazo configurado no se consulta
    ...(fichaIds.length
      ? ([
          prisma.trainingSession.groupBy({ by: ["userId"], where: { userId: { in: fichaIds }, status: { not: "PLANNED" } }, _max: { date: true } }),
          prisma.personalRecord.groupBy({ by: ["userId"], where: { userId: { in: fichaIds } }, _max: { achievedOn: true } }),
          prisma.testResult.groupBy({ by: ["userId"], where: { userId: { in: fichaIds } }, _max: { date: true } }),
          prisma.managedAthlete.findMany({ where: { userId: { in: fichaIds } }, select: { userId: true, createdAt: true } }),
        ] as const)
      : ([[], [], [], []] as const)),
  ]);
  const last = new Map<string, string>();
  const seen = (id: string, d: Date | null) => {
    const iso = d ? toIsoDay(d) : null;
    if (iso && iso > (last.get(id) ?? "")) last.set(id, iso);
  };
  for (const s of sessions) seen(s.userId, s._max.date);
  for (const m of marks) seen(m.userId, m._max.achievedOn);
  for (const t of tests) seen(t.userId, t._max.date);
  const created = new Map(since.map((f) => [f.userId, localDay(f.createdAt)]));
  return {
    ending: endingPlans(rows),
    noPlan: withoutPlan(rows),
    silent: silentFichas(rows.map((r) => ({ ...r, lastLog: last.get(r.id) ?? null, since: created.get(r.id) ?? todayIso })), noLogDays, todayIso),
    competitions: jointCalendar(events.map((e) => ({ userId: e.userId, title: e.title, date: toIsoDay(e.startAt) })), new Map(planners.map((r) => [r.id, r.name]))),
  };
}
