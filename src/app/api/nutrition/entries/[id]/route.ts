import { z } from "zod";

import { ApiError, parseBody, route } from "@/lib/api";
import { trashMeal } from "@/lib/account/trash";
import { requireUser } from "@/lib/auth/session";
import { toIsoDay } from "@/lib/dates";
import { eatenAtFromTime, timeSchema } from "@/lib/nutrition/entry-time";
import { prisma } from "@/lib/prisma";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/nutrition/entries/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { id: trashId } = await trashMeal(user.id, id);
  return { ok: true, trashId };
});

/** Marcar o desmarcar como rico en hierro (salud de la mujer) y/o poner o quitar la hora de la toma («HH:mm» de Madrid; null la quita). */
export const PATCH = route(async (req, ctx: RouteContext<"/api/nutrition/entries/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const b = await parseBody(req, z.object({ ironRich: z.boolean().optional(), time: timeSchema.nullable().optional() }).refine((d) => d.ironRich !== undefined || d.time !== undefined, "Nada que cambiar"));
  const row = await prisma.macros.findFirst({ where: { id, userId: user.id }, select: { date: true } });
  if (!row) throw new ApiError(404, "Entrada no encontrada");
  await prisma.macros.update({
    where: { id },
    data: { ...(b.ironRich !== undefined ? { ironRich: b.ironRich } : {}), ...(b.time !== undefined ? { eatenAt: b.time ? eatenAtFromTime(toIsoDay(row.date), b.time) : null } : {}) },
  });
  return { ok: true };
});
