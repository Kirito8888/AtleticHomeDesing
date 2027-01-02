import "server-only";
import { cache } from "react";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { dateOnly, localDay, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { notFromStrava } from "@/lib/strava/policy";
import { feelingSchema } from "@/lib/training/schemas";

import { clampPhase, protocolPhasesSchema, type ProtocolPhases } from "./return-protocol";
import { returnStep, type StepResult } from "./return-step";
import { worstPain } from "./session-pain";
import { painForSessions, zonesForArea } from "./session-pain-service";

/** Salud (art. 9): solo la dueña, o la entrenadora con `RECOVERY` + `COACH_RECOVERY` (lo resuelve `resolveAthleteId`). Nada a la IA ni al informe. */
export type ReturnProposal = {
  injuryId: string;
  area: string;
  current: number;
  phases: ProtocolPhases;
  step: StepResult;
  /** Sesiones hechas desde el inicio de la fase que se han mirado. */
  sessionsSince: number;
  since: string;
};

/** Dolor de una sesión = el mayor `feelings[].pain` de la zona de la lesión; sin esa zona, 0 (hoy solo se anota con molestia). */
function zonePain(feelings: unknown, area: string): number {
  const r = feelingSchema.array().safeParse(feelings);
  if (!r.success) return 0;
  return r.data.filter((f) => f.area === area).reduce((m, f) => Math.max(m, f.pain), 0);
}

/** Propuesta del escalón de la lesión activa más reciente (o la pedida). `null` si no hay protocolo activo legible. */
const findProtocol = (userId: string, injuryId?: string) =>
  prisma.returnProtocol.findFirst({
    where: { userId, ...(injuryId ? { injuryId } : {}), injury: { resolvedOn: null } },
    orderBy: { updatedAt: "desc" },
    include: { injury: { select: { area: true, pain: true } } },
  });

/**
 * AT13 · Protocolo de vuelta activo más reciente, memoizado por petición: «Hoy» lo lee para el semáforo
 * (`getDashboard`) y para el escalón. «Aceptar» (`acceptStep`) no lo usa: relee con la lesión dentro del candado.
 */
export const latestActiveProtocol = cache((userId: string) => findProtocol(userId));

export async function returnProposal(userId: string, injuryId?: string): Promise<ReturnProposal | null> {
  const p = injuryId ? await findProtocol(userId, injuryId) : await latestActiveProtocol(userId);
  if (!p) return null;
  const parsed = protocolPhasesSchema.safeParse(p.phases);
  if (!parsed.success) return null;
  const phases = parsed.data;
  const current = clampPhase(phases, p.current);
  const since = phases[current].since ?? p.createdAt.toISOString();
  const rows = await prisma.trainingSession.findMany({
    // Nunca lo importado (Strava/Apple no traen dolor: contarlo como «sin dolor» inflaría el avance)
    where: { userId, status: "COMPLETED", date: { gte: dateOnly(localDay(new Date(since))) }, ...notFromStrava },
    orderBy: [{ date: "asc" }, { startedAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, date: true, feelings: true },
    take: 200,
  });
  // v3.8 AT6 · además de los `feelings` antiguos, el dolor de los tres momentos (durante, a la hora, al día siguiente)
  // de las zonas propias ligadas a la zona de la lesión. Con registro de AT6 pero sin dato de esas zonas = null (ni
  // suma ni corta); sin ningún registro de AT6 = lo de siempre (feelings, o 0 si no hay molestia anotada).
  const linked = await zonesForArea(userId, p.injury.area);
  const logged = linked.length ? await painForSessions(userId, rows.map((r) => r.id)) : new Map();
  const sessions = rows.map((s) => {
    const old = zonePain(s.feelings, p.injury.area);
    const view = logged.get(s.id);
    if (!view) return { date: toIsoDay(s.date), pain: old };
    const w = worstPain(view, linked);
    return { date: toIsoDay(s.date), pain: w == null ? (old > 0 ? old : null) : Math.max(w, old) };
  });
  const step = returnStep(phases, current, { sessions, painNow: p.injury.pain });
  return { injuryId: p.injuryId, area: p.injury.area, current, phases, step, sessionsSince: sessions.length, since };
}

/**
 * «Aceptar» el escalón propuesto: lo único que cambia `current`. Se recalcula en el servidor y solo vale si sigue
 * siendo la misma propuesta (`from`/`to`) y es subir o bajar; si no, 409.
 */
export async function acceptStep(userId: string, injuryId: string, input: { from: number; to: number }) {
  const own = await prisma.returnProtocol.findFirst({ where: { userId, injuryId, injury: { resolvedOn: null } }, select: { id: true } });
  if (!own) throw new ApiError(404, "Vuelta por fases no encontrada");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"return-step:" + own.id}))`;
    const prop = await returnProposal(userId, injuryId);
    if (!prop) throw new ApiError(404, "Vuelta por fases no encontrada");
    const s = prop.step;
    if ((s.kind !== "advance" && s.kind !== "step-down") || s.from !== input.from || s.to !== input.to) throw new ApiError(409, "La propuesta ha cambiado: revísala de nuevo");
    const phases = prop.phases.map((ph, i) => (i === s.to ? { ...ph, since: new Date().toISOString() } : ph));
    await tx.returnProtocol.update({ where: { id: own.id }, data: { current: s.to, phases: phases as unknown as Prisma.InputJsonValue } });
    return { ok: true, current: s.to };
  });
}

/** Datos serializables para pintar la tarjeta (sin nombres, fechas ni valores de otras sesiones). */
export function stepCardData(p: ReturnProposal) {
  const ph = p.phases[p.current];
  return {
    injuryId: p.injuryId,
    area: p.area,
    phaseName: ph.name,
    phaseIndex: p.current,
    phaseCount: p.phases.length,
    maxPain: ph.maxPain,
    intensityMax: ph.intensityMax ?? null,
    throwCap: ph.throwCap ? { session: ph.throwCap.session ?? null, week: ph.throwCap.week ?? null } : null,
    step: { kind: p.step.kind, from: p.step.from, to: p.step.to, reason: p.step.reason },
  };
}
