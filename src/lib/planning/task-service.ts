import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { dateOnly, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

import { nextDue } from "./recurrence";

type Patch = Omit<Prisma.TaskUncheckedUpdateInput, "dueDate" | "completedAt"> & { status?: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED"; dueDate?: string | null; repeatUnit?: "DAY" | "WEEK" | "MONTH" | null };

/** Fecha y día ancla de una tarea repetida: sin fecha, empieza hoy. */
export function repeatFields(unit: string | null | undefined, dueDate: string | null | undefined) {
  const due = dueDate ? dateOnly(dueDate) : unit ? today() : null;
  return { dueDate: due, repeatAnchorDay: unit && due ? due.getUTCDate() : null };
}

/**
 * Cambia una tarea propia. Al completar una repetida nace la siguiente, una sola vez (la marca
 * `repeatNextId` se pone en la misma transacción); al desmarcarla, la siguiente sin tocar se retira.
 */
export async function patchTask(userId: string, id: string, data: Patch) {
  return prisma.$transaction(async (tx) => {
    // Bloquea la fila: dos «completar» a la vez no crean dos siguientes.
    await tx.$queryRaw`SELECT 1 FROM "Task" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
    const task = await tx.task.findFirst({ where: { id, userId } });
    if (!task) throw new ApiError(404, "Tarea no encontrada");
    const { dueDate, status, ...rest } = data;
    const unit = data.repeatUnit === undefined ? task.repeatUnit : data.repeatUnit;
    const schedule =
      dueDate !== undefined || data.repeatUnit !== undefined
        ? repeatFields(unit, dueDate !== undefined ? dueDate : task.dueDate ? toIsoDay(task.dueDate) : null)
        : null;
    const updated = await tx.task.update({
      where: { id },
      data: { ...rest, status, ...(schedule ?? {}), completedAt: status === undefined ? undefined : status === "DONE" ? (task.completedAt ?? new Date()) : null },
    });
    if (status === "DONE" && updated.repeatUnit && !updated.repeatNextId) {
      const now = toIsoDay(today());
      const due = nextDue(updated.dueDate ? toIsoDay(updated.dueDate) : now, updated.repeatUnit, updated.repeatEvery, updated.repeatAnchorDay, now);
      const nextId = randomUUID();
      await tx.task.create({
        data: {
          id: nextId,
          userId,
          title: updated.title,
          description: updated.description,
          priority: updated.priority,
          tags: updated.tags,
          dueDate: dateOnly(due),
          repeatUnit: updated.repeatUnit,
          repeatEvery: updated.repeatEvery,
          repeatAnchorDay: updated.repeatAnchorDay ?? dateOnly(due).getUTCDate(),
        },
      });
      return tx.task.update({ where: { id }, data: { repeatNextId: nextId } });
    }
    if (status && status !== "DONE" && task.status === "DONE" && task.repeatNextId) {
      const next = await tx.task.findFirst({ where: { id: task.repeatNextId, userId } });
      // Sin tocar desde que nació: se retira para no tener dos. Si ya se cambió o completó, se queda.
      if (next && next.status === "TODO" && next.updatedAt.getTime() === next.createdAt.getTime()) {
        await tx.task.delete({ where: { id: next.id } });
        return tx.task.update({ where: { id }, data: { repeatNextId: null } });
      }
    }
    return updated;
  });
}
