import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

import { dateOnly, today, toIsoDay } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";
import { todayMaxTemp } from "@/lib/weather";

import { waterTarget } from "./hydration";

export const waterSchema = z.object({ date: isoDate, ml: z.number().int().min(50).max(3000), clientKey: z.string().trim().min(1).max(120).optional() });

export async function addWater(userId: string, input: z.infer<typeof waterSchema>) {
  const { clientKey } = input;
  const find = () => prisma.hydrationLog.findUnique({ where: { userId_clientKey: { userId, clientKey: clientKey! } }, select: { id: true } });
  if (clientKey) {
    const dup = await find();
    if (dup) return dup;
  }
  try {
    return await prisma.hydrationLog.create({ data: { userId, date: dateOnly(input.date), ml: input.ml, clientKey }, select: { id: true } });
  } catch (err) {
    // Dos reenvíos a la vez de la misma toma: gana el primero
    if (clientKey && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const dup = await find();
      if (dup) return dup;
    }
    throw err;
  }
}

/** Deshace la última anotación del día. */
export async function undoWater(userId: string, date: string) {
  const last = await prisma.hydrationLog.findFirst({ where: { userId, date: dateOnly(date) }, orderBy: { createdAt: "desc" } });
  if (last) await prisma.hydrationLog.delete({ where: { id: last.id } });
}

export async function hydrationDay(userId: string, day: string) {
  const date = dateOnly(day);
  const [sum, prefs, profile, sessions] = await Promise.all([
    prisma.hydrationLog.aggregate({ where: { userId, date }, _sum: { ml: true } }),
    getPrefs(userId),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { bodyWeightKg: true } }),
    prisma.trainingSession.count({ where: { userId, date, status: { in: ["COMPLETED", "PLANNED"] } } }),
  ]);
  const maxTemp = prefs.track && day === toIsoDay(today()) && process.env.LIFEOS_NO_WEATHER !== "1" ? await todayMaxTemp(prefs.track.lat, prefs.track.lon, day) : null;
  const t = waterTarget(prefs, profile?.bodyWeightKg ?? null, sessions > 0, maxTemp);
  return { ml: sum._sum.ml ?? 0, target: t.ml, hot: t.hot, hasSession: t.hasSession, maxTemp };
}
