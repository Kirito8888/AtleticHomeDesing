import "server-only";

import { addDays, localDay, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

import { associate, type DayMetrics, WINDOW_DAYS } from "./habit-association";

/** Solo lo propio y solo lectura. */
export async function habitAssociations(userId: string, minDays: number) {
  const now = today();
  const from = addDays(now, -WINDOW_DAYS);
  const [habits, rows] = await Promise.all([
    prisma.habit.findMany({ where: { userId, archived: false }, orderBy: { createdAt: "asc" }, include: { logs: { where: { date: { gte: from } }, select: { date: true } } } }),
    prisma.recoveryMetrics.findMany({ where: { userId, date: { gte: from } }, select: { date: true, sleepHours: true, hrvRmssdMs: true, restingHr: true, readinessScore: true } }),
  ]);
  const metrics = new Map<string, DayMetrics>(rows.map(({ date, ...m }) => [toIsoDay(date), m]));
  return habits.map((h) => {
    const done = new Set(h.logs.map((l) => toIsoDay(l.date)));
    const since = [localDay(h.createdAt), ...done].sort()[0]!;
    return { id: h.id, name: h.name, metrics: associate(since, done, metrics, toIsoDay(now), minDays) };
  });
}
