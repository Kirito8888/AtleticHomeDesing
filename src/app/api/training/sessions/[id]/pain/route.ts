import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { painForSession, savePain } from "@/lib/recovery/session-pain-service";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";

type Ctx = RouteContext<"/api/training/sessions/[id]/pain">;

/**
 * v3.8 AT6 · Dolor por zona de una sesión (durante, a la hora, al día siguiente). Salud (art. 9): solo la dueña (ajena =
 * 404); la entrenadora no tiene ruta (solo ve avisos `pain` con consentimiento, por `staffAlerts`).
 */
export const GET = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  if (!(await prisma.trainingSession.findFirst({ where: { id, userId: user.id }, select: { id: true } }))) throw new ApiError(404, "Sesión no encontrada");
  return painForSession(user.id, id);
});

/** Anota un momento. Lo usa la bandeja sin red: idempotente por `clientKey`. */
export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, z.object({}).passthrough());
  return savePain(user.id, { ...body, sessionId: id });
});
