import "server-only";

import type { z } from "zod";

import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { savingsState } from "@/lib/finance/savings";
import type { savingsEntrySchema, savingsGoalSchema, savingsPatchSchema } from "@/lib/finance/savings-schema";
import { prisma } from "@/lib/prisma";

const MAX_GOALS = 50;

/** Metas de la dueña con sus apuntes, la que antes vence primero. */
export async function savingsGoals(userId: string) {
  const rows = await prisma.savingsGoal.findMany({ where: { userId }, orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }], include: { entries: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] } } });
  return rows.map((g) => ({ id: g.id, name: g.name, targetCents: g.targetCents, dueOn: toIsoDay(g.dueOn), entries: g.entries.map((e) => ({ id: e.id, date: toIsoDay(e.date), amountCents: e.amountCents })) }));
}

export async function listSavings(userId: string, today: string) {
  return (await savingsGoals(userId)).map((g) => ({ ...g, ...savingsState(g, today) }));
}
export type SavingsGoalView = Awaited<ReturnType<typeof listSavings>>[number];

async function ownGoal(userId: string, id: string) {
  if (!(await prisma.savingsGoal.count({ where: { id, userId } }))) throw new ApiError(404, "Meta no encontrada");
}

const assertFuture = (dueOn: string, today: string) => {
  if (dueOn <= today) throw new ApiError(400, "La fecha de la meta tiene que ser posterior a hoy");
};

export async function createSavingsGoal(userId: string, g: z.infer<typeof savingsGoalSchema>, today: string) {
  assertFuture(g.dueOn, today);
  if ((await prisma.savingsGoal.count({ where: { userId } })) >= MAX_GOALS) throw new ApiError(409, `Como mucho ${MAX_GOALS} metas`);
  return prisma.savingsGoal.create({
    data: { userId, name: g.name, targetCents: g.targetCents, dueOn: dateOnly(g.dueOn), ...(g.savedCents ? { entries: { create: { date: dateOnly(today), amountCents: g.savedCents } } } : {}) },
    select: { id: true },
  });
}

export async function updateSavingsGoal(userId: string, id: string, p: z.infer<typeof savingsPatchSchema>, today: string) {
  await ownGoal(userId, id);
  if (p.dueOn) assertFuture(p.dueOn, today);
  await prisma.savingsGoal.update({ where: { id }, data: { ...p, dueOn: p.dueOn ? dateOnly(p.dueOn) : undefined } });
}

export async function deleteSavingsGoal(userId: string, id: string) {
  await ownGoal(userId, id);
  await prisma.savingsGoal.delete({ where: { id } });
}

/** Cambia los apuntes y comprueba que lo ahorrado no queda en negativo; el candado de la meta evita dos retiradas a la vez. */
async function changeEntries(userId: string, goalId: string, change: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.savingsGoal.updateMany({ where: { id: goalId, userId }, data: { updatedAt: new Date() } });
    if (!count) throw new ApiError(404, "Meta no encontrada");
    await change(tx);
    const sum = await tx.savingsEntry.aggregate({ where: { goalId }, _sum: { amountCents: true } });
    if ((sum._sum.amountCents ?? 0) < 0) throw new ApiError(409, "No puedes retirar más de lo que hay apuntado en la meta");
  });
}

export async function addSavingsEntry(userId: string, goalId: string, e: z.infer<typeof savingsEntrySchema>, today: string) {
  if (e.date > today) throw new ApiError(400, "La aportación no puede tener fecha futura");
  await changeEntries(userId, goalId, async (tx) => void (await tx.savingsEntry.create({ data: { goalId, date: dateOnly(e.date), amountCents: e.amountCents } })));
}

export async function deleteSavingsEntry(userId: string, goalId: string, entryId: string) {
  await changeEntries(userId, goalId, async (tx) => {
    const { count } = await tx.savingsEntry.deleteMany({ where: { id: entryId, goalId } });
    if (!count) throw new ApiError(404, "Aportación no encontrada");
  });
}
