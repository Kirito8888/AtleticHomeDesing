import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import { clampPhase, defaultProtocol, type ProtocolPhases, protocolPhasesSchema } from "./return-protocol";

async function ownInjury(userId: string, injuryId: string) {
  const inj = await prisma.injury.findFirst({ where: { id: injuryId, userId }, select: { id: true, area: true, limitsTraining: true } });
  if (!inj) throw new ApiError(404, "Lesión no encontrada");
  return inj;
}

/** Crea la vuelta por fases con la plantilla genérica (lanzamientos si es brazo/hombro/codo o limita el entreno). */
export async function startProtocol(userId: string, injuryId: string) {
  const inj = await ownInjury(userId, injuryId);
  const throwing = inj.limitsTraining || ["SHOULDER", "ELBOW", "WRIST_HAND", "UPPER_BACK", "LOWER_BACK"].includes(inj.area);
  const phases = defaultProtocol(throwing);
  return prisma.returnProtocol.upsert({
    where: { injuryId },
    create: { userId, injuryId, phases: phases as unknown as Prisma.InputJsonValue },
    update: {},
  });
}

/**
 * Guarda las fases (criterios marcados o editados). AT2: ya NO recalcula la fase actual (solo «Aceptar» la cambia;
 * aquí se acota a las que existen) y `since` lo decide el servidor: se conserva por posición, el del cliente se ignora.
 */
export async function saveProtocol(userId: string, injuryId: string, raw: unknown) {
  await ownInjury(userId, injuryId);
  const incoming = protocolPhasesSchema.parse(raw);
  const prev = await prisma.returnProtocol.findUnique({ where: { injuryId }, select: { phases: true, current: true } });
  if (!prev) throw new ApiError(404, "Vuelta por fases no encontrada");
  const old = protocolPhasesSchema.safeParse(prev.phases);
  const phases = incoming.map((ph, i) => ({ ...ph, since: old.success ? (old.data[i]?.since ?? null) : null }));
  return prisma.returnProtocol.update({ where: { injuryId }, data: { phases: phases as unknown as Prisma.InputJsonValue, current: clampPhase(phases, prev.current) } });
}

export async function deleteProtocol(userId: string, injuryId: string) {
  await ownInjury(userId, injuryId);
  await prisma.returnProtocol.deleteMany({ where: { injuryId } });
}

export function readProtocol(raw: unknown): ProtocolPhases | null {
  const r = protocolPhasesSchema.safeParse(raw);
  return r.success ? r.data : null;
}
