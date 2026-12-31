import "server-only";

import type { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import type { RunUpMark } from "@/lib/training/run-up";
import { MAX_CHECKS, MAX_RUN_UPS, type runUpCheckSchema, type runUpSchema } from "@/lib/training/run-up-schema";

// v3.27 · Talonamiento: solo de su dueña (otra cuenta, entrenadora y club = 404).

type RunUpInput = z.infer<typeof runUpSchema>;
type CheckInput = z.infer<typeof runUpCheckSchema>;

export async function listRunUps(userId: string) {
  const rows = await prisma.runUp.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    include: { checks: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] } },
  });
  return rows.map((r) => ({
    id: r.id,
    event: r.event as string,
    name: r.name,
    steps: r.steps,
    marks: r.marks as unknown as RunUpMark[],
    note: r.note,
    checks: r.checks.map((c) => ({ id: c.id, date: toIsoDay(c.date), distanceM: c.distanceM, windMs: c.windMs, offsetCm: c.offsetCm, place: c.place, note: c.note })),
  }));
}
export type RunUpView = Awaited<ReturnType<typeof listRunUps>>[number];

async function ownRunUp(userId: string, id: string) {
  if (!(await prisma.runUp.count({ where: { id, userId } }))) throw new ApiError(404, "Talonamiento no encontrado");
}

const data = (p: RunUpInput) => ({ event: p.event, name: p.name, steps: p.steps ?? null, marks: p.marks as unknown as Prisma.InputJsonValue, note: p.note || null });

export async function createRunUp(userId: string, p: RunUpInput) {
  if ((await prisma.runUp.count({ where: { userId } })) >= MAX_RUN_UPS) throw new ApiError(409, `Como mucho ${MAX_RUN_UPS} talonamientos`);
  return prisma.runUp.create({ data: { userId, ...data(p) }, select: { id: true } });
}

export async function updateRunUp(userId: string, id: string, p: RunUpInput) {
  await ownRunUp(userId, id);
  await prisma.runUp.update({ where: { id }, data: data(p) });
}

export async function deleteRunUp(userId: string, id: string) {
  await ownRunUp(userId, id);
  await prisma.runUp.delete({ where: { id } });
}

export async function addRunUpCheck(userId: string, id: string, c: CheckInput) {
  await ownRunUp(userId, id);
  if ((await prisma.runUpCheck.count({ where: { runUpId: id } })) >= MAX_CHECKS) throw new ApiError(409, `Como mucho ${MAX_CHECKS} apuntes por talonamiento`);
  return prisma.runUpCheck.create({
    data: { runUpId: id, date: dateOnly(c.date), distanceM: c.distanceM, windMs: c.windMs ?? null, offsetCm: c.offsetCm ?? null, place: c.place || null, note: c.note || null },
    select: { id: true },
  });
}

export async function deleteRunUpCheck(userId: string, id: string, checkId: string) {
  await ownRunUp(userId, id);
  const { count } = await prisma.runUpCheck.deleteMany({ where: { id: checkId, runUpId: id } });
  if (!count) throw new ApiError(404, "Apunte no encontrado");
}
