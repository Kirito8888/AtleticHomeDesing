import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { localDay } from "@/lib/dates";
import { fastingEligibility, fastPatchSchema, fastProblem, fastStartSchema, fastStatus, FASTING_MINOR_TEXT, FASTING_NO_BIRTH_TEXT, overlaps, type FastingEligibility, scheduleSchema } from "@/lib/nutrition/fasting";
import { prisma } from "@/lib/prisma";

export async function fastingAccess(userId: string, now = new Date()): Promise<FastingEligibility> {
  const p = await prisma.athleteProfile.findUnique({ where: { userId }, select: { birthDate: true } });
  return fastingEligibility(p?.birthDate ? p.birthDate.toISOString().slice(0, 10) : null, localDay(now));
}

/** Toda función de escritura/lectura de ayuno pasa por aquí: el servidor decide, no la interfaz. */
async function requireAdult(userId: string, now: Date) {
  const e = await fastingAccess(userId, now);
  if (e === "MINOR") throw new ApiError(403, FASTING_MINOR_TEXT);
  if (e === "UNKNOWN") throw new ApiError(403, FASTING_NO_BIRTH_TEXT);
}

const out = (f: { id: string; startAt: Date; endAt: Date | null; targetMinutes: number; note: string | null }) => ({ id: f.id, startAt: f.startAt.toISOString(), endAt: f.endAt?.toISOString() ?? null, targetMinutes: f.targetMinutes, note: f.note });

export async function fastingOverview(userId: string, now = new Date()) {
  const access = await fastingAccess(userId, now);
  if (access !== "ADULT") return { access, status: { state: "NONE" as const }, fasts: [], schedule: null };
  const [fasts, schedule] = await Promise.all([
    prisma.fast.findMany({ where: { userId, startAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }, orderBy: { startAt: "desc" }, take: 60 }),
    prisma.fastSchedule.findUnique({ where: { userId } }),
  ]);
  const active = fasts.find((f) => !f.endAt) ?? null;
  const status = fastStatus(now, active, schedule, fasts[0]?.startAt ?? null);
  return { access, status, fasts: fasts.map(out), schedule: schedule ? { weekdays: schedule.weekdays, startTime: schedule.startTime, targetMinutes: schedule.targetMinutes, active: schedule.active } : null };
}

/** Solo para «Hoy»: estado de un vistazo (nada si es menor, sin fecha o sin ayuno activo ni previsto). */
export async function fastingToday(userId: string, now = new Date()) {
  const o = await fastingOverview(userId, now);
  if (o.access !== "ADULT" || o.status.state === "NONE") return null;
  return { status: JSON.parse(JSON.stringify(o.status)) as Exclude<typeof o.status, { state: "NONE" }>, activeId: o.fasts.find((f) => !f.endAt)?.id ?? null };
}

async function assertNoOverlap(userId: string, cand: { startAt: Date; endAt: Date | null; targetMinutes: number }, now: Date, ignoreId?: string) {
  const near = await prisma.fast.findMany({ where: { userId, ...(ignoreId ? { id: { not: ignoreId } } : {}), OR: [{ endAt: null }, { endAt: { gt: new Date(cand.startAt.getTime() - 7 * 86_400_000) } }] } });
  if (near.some((f) => overlaps(f, cand, now))) throw new ApiError(409, "Ese ayuno se solapa con otro");
}

export async function startFast(userId: string, input: z.infer<typeof fastStartSchema>, now = new Date()) {
  await requireAdult(userId, now);
  const startAt = input.startAt ?? now;
  const problem = fastProblem(startAt, null, now);
  if (problem) throw new ApiError(400, problem);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"fast:" + userId}))`;
    if (await tx.fast.findFirst({ where: { userId, endAt: null }, select: { id: true } })) throw new ApiError(409, "Ya tienes un ayuno en marcha");
    const cand = { startAt, endAt: null, targetMinutes: input.targetMinutes };
    const near = await tx.fast.findMany({ where: { userId, endAt: { gt: startAt } } });
    if (near.some((f) => overlaps(f, cand, now))) throw new ApiError(409, "Ese ayuno se solapa con otro");
    return out(await tx.fast.create({ data: { userId, startAt, targetMinutes: input.targetMinutes, note: input.note ?? null } }));
  });
}

export async function patchFast(userId: string, id: string, p: z.infer<typeof fastPatchSchema>, now = new Date()) {
  await requireAdult(userId, now);
  const f = await prisma.fast.findFirst({ where: { id, userId } });
  if (!f) throw new ApiError(404, "Ayuno no encontrado");
  const startAt = p.startAt ?? f.startAt;
  const endAt = p.stop ? (f.endAt ?? now) : p.endAt !== undefined ? p.endAt : f.endAt;
  const targetMinutes = p.targetMinutes ?? f.targetMinutes;
  const problem = fastProblem(startAt, endAt, now);
  if (problem) throw new ApiError(400, problem);
  await assertNoOverlap(userId, { startAt, endAt, targetMinutes }, now, id);
  return out(await prisma.fast.update({ where: { id }, data: { startAt, endAt, targetMinutes, ...(p.note !== undefined ? { note: p.note } : {}) } }));
}

export async function deleteFast(userId: string, id: string, now = new Date()) {
  await requireAdult(userId, now);
  const { count } = await prisma.fast.deleteMany({ where: { id, userId } });
  if (!count) throw new ApiError(404, "Ayuno no encontrado");
}

export async function putSchedule(userId: string, input: z.infer<typeof scheduleSchema>, now = new Date()) {
  await requireAdult(userId, now);
  const data = { weekdays: [...new Set(input.weekdays)].sort(), startTime: input.startTime, targetMinutes: input.targetMinutes, active: input.active };
  const s = await prisma.fastSchedule.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { weekdays: s.weekdays, startTime: s.startTime, targetMinutes: s.targetMinutes, active: s.active };
}

export async function deleteSchedule(userId: string, now = new Date()) {
  await requireAdult(userId, now);
  await prisma.fastSchedule.deleteMany({ where: { userId } });
}
