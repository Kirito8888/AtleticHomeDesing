import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { savePain } from "@/lib/recovery/session-pain-service";
import { notFromStrava } from "@/lib/strava/policy";

import { createSessionSchema } from "./schemas";
import { updateTrainingSession } from "./service";

/**
 * v3.8 AT6 · Cierre rápido de una sesión planificada: la deja COMPLETED con lo precargado (+ lo que tocó la usuaria) y
 * guarda el dolor «durante» (zonas propias de AT5, cifrado). Idempotente para la bandeja sin red: cerrar dos veces no
 * rehace la sesión (si ya está hecha solo se aplica el dolor, que por `clientKey`/`savedAt` tampoco se duplica).
 */
export const closeInputSchema = z
  .object({
    session: z.unknown(),
    zones: z.record(z.string().min(1).max(40), z.number().int().min(0).max(10)).default({}),
    savedAt: z.number().int().positive().optional(),
    clientKey: z.string().min(8).max(64).optional(),
  })
  .strict();

export async function closeSession(userId: string, id: string, raw: unknown) {
  const i = closeInputSchema.parse(raw);
  const s = await prisma.trainingSession.findFirst({ where: { id, userId, ...notFromStrava }, select: { status: true } });
  if (!s) throw new ApiError(404, "Sesión no encontrada");
  let tss: number | null = null;
  if (s.status !== "COMPLETED") {
    const body = createSessionSchema.parse({ ...(i.session as object), status: "COMPLETED" });
    const done = await updateTrainingSession(userId, id, body);
    tss = (done as { tss?: number | null }).tss ?? null;
  }
  // Solo lo anotado: sin zonas tocadas no hay dato (nunca se inventa un 0)
  const pain = Object.keys(i.zones).length ? await savePain(userId, { sessionId: id, moment: "DURING", zones: i.zones, savedAt: i.savedAt, clientKey: i.clientKey }) : null;
  return { ok: true, id, tss, painApplied: pain?.applied ?? null };
}
