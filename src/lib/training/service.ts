import "server-only";

import type { z } from "zod";

import { Prisma, type TechnicalEvent, type TssMethod } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { isPrivateSource } from "@/lib/strava/policy";
import { bestTimesByDistance } from "@/lib/training/disciplines";
import { computePmc } from "@/lib/training/pmc";
import { computeReadiness } from "@/lib/training/readiness";
import type { CreateSessionInput, RecoveryInput, strengthSetSchema, trackDetailSchema } from "@/lib/training/schemas";
import { estimatesRm, normalizeSets } from "@/lib/training/set-types";
import { estimateOneRm, repsInReserve, tonnageKg } from "@/lib/training/strength";
import { computeSessionTss, type Thresholds } from "@/lib/training/tss";
import { attachConditions } from "@/lib/training/conditions-service";

const SWIM = "SWIM";

type PreparedSet = z.infer<typeof strengthSetSchema> & { bodyweightFactor: number; est1RmKg: number | null };

interface PrCandidates {
  technical: { event: TechnicalEvent; implementWeightG?: number | null; isCompetition: boolean; bestMarkM: number } | null;
  strengthSets: PreparedSet[];
  /** Mejores tiempos por distancia de una sesión de pista (carrera/velocidad/vallas). */
  trackTimes: Array<{ distanceM: number; timeSec: number }>;
  isCompetition: boolean;
}

/** Umbrales vigentes en una fecha (registro con mayor effectiveFrom ≤ fecha). */
export async function thresholdsAt(userId: string, date: Date): Promise<Thresholds | null> {
  return prisma.thresholdHistory.findFirst({
    where: { userId, effectiveFrom: { lte: date } },
    orderBy: { effectiveFrom: "desc" },
  });
}

function derivePaces(track: z.infer<typeof trackDetailSchema>) {
  const time = track.movingTimeSec;
  const dist = track.distanceM;
  if (!time || !dist) return { avgPaceSecPerKm: null, avgPaceSecPer100m: null };
  return track.modality === SWIM
    ? { avgPaceSecPerKm: null, avgPaceSecPer100m: time / (dist / 100) }
    : { avgPaceSecPerKm: time / (dist / 1000), avgPaceSecPer100m: null };
}

/**
 * Crea una sesión completa (cabecera + detalle), calcula derivados
 * (ritmos, tonelaje, 1RM estimado, mejor marca, TSS), detecta marcas
 * personales y recalcula la serie PMC desde la fecha de la sesión.
 */
export async function createTrainingSession(
  userId: string,
  plannedById: string | null,
  input: CreateSessionInput,
  /** `skipLoads`: no recalcula la carga; quien crea varias sesiones (restaurar, Strava) la recalcula una vez al final. */
  opts: { replace?: { id: string; date: Date }; id?: string; skipLoads?: boolean; keep?: { source: string | null; externalId: string | null; closedAt?: Date | null } } = {},
) {
  const date = dateOnly(input.date);
  // v1.6 · registro sin conexión: el mismo clientId no crea dos sesiones (reenvío tras perder la respuesta)
  if (input.clientId && !opts.replace) {
    const dup = await prisma.trainingSession.findUnique({ where: { userId_clientId: { userId, clientId: input.clientId } } });
    if (dup) return { ...dup, newPersonalRecords: [], tssCandidates: [], duplicate: true as const };
  }
  // El ciclo enlazado debe ser de la dueña de la sesión (v3.0 R)
  if (input.cycleId && !(await prisma.trainingCycle.findFirst({ where: { id: input.cycleId, userId }, select: { id: true } }))) {
    throw new ApiError(400, "El ciclo indicado no existe");
  }
  const track = "track" in input ? input.track : null;
  const technical = "technical" in input ? input.technical : null;
  const strength = "strength" in input ? input.strength : null;

  const [profile, thresholds, exercises] = await Promise.all([
    prisma.athleteProfile.findUnique({ where: { userId } }),
    thresholdsAt(userId, date),
    strength?.sets.length
      ? prisma.exercise.findMany({
          where: {
            id: { in: [...new Set(strength.sets.map((s) => s.exerciseId))] },
            OR: [{ userId: null }, { userId }],
          },
        })
      : Promise.resolve([]),
  ]);

  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  if (strength) {
    const missing = strength.sets.find((s) => !exerciseById.has(s.exerciseId));
    if (missing) throw new ApiError(400, `Ejercicio desconocido: ${missing.exerciseId}`);
  }

  const bodyWeight = strength?.bodyWeightKg ?? profile?.bodyWeightKg ?? null;
  const strengthSets: PreparedSet[] = normalizeSets(strength?.sets ?? []).map((s) => {
    const ex = exerciseById.get(s.exerciseId)!;
    const load = s.weightKg + ex.bodyweightFactor * (bodyWeight ?? 0);
    return {
      ...s,
      bodyweightFactor: ex.bodyweightFactor,
      est1RmKg: !estimatesRm(s) ? null : estimateOneRm(load, s.reps, repsInReserve(s)),
    };
  });

  const paces = track ? derivePaces(track) : { avgPaceSecPerKm: null, avgPaceSecPer100m: null };
  const validMarks = (technical?.attempts ?? []).filter((a) => !a.isFoul && a.isMeasured && a.markM != null);
  const bestMarkM = validMarks.length ? Math.max(...validMarks.map((a) => a.markM!)) : null;

  const tssResult = computeSessionTss({
    type: input.type,
    durationSec: input.durationSec,
    sessionRpe: input.sessionRpe,
    manualTss: input.manualTss,
    sex: profile?.sex,
    thresholds,
    track: track ? { ...track, ...paces } : null,
    technical: technical ? { attempts: technical.attempts.length } : null,
    strength: strength ? { sets: strengthSets, bodyWeightKg: bodyWeight } : null,
  });

  const counts = input.status === "COMPLETED";

  const session = await prisma
    .$transaction(async (tx) => {
    // v3.16 V1 · Los intentos conservan su id al recrearse. Solo se aceptan ids que ya eran de esta sesión (editar) o que
    // vienen de su copia en la papelera y están libres (`opts.id`); cualquier otro se ignora y el intento nace con id nuevo.
    const keepIds = new Set<string>();
    if (opts.replace) {
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${`throw-video:${userId}`}))`;
      for (const a of await tx.technicalAttempt.findMany({ where: { technicalSession: { sessionId: opts.replace.id } }, select: { id: true } })) keepIds.add(a.id);
    } else if (opts.id && technical) {
      const asked = technical.attempts.flatMap((a) => (a.id ? [a.id] : []));
      const taken = new Set((await tx.technicalAttempt.findMany({ where: { id: { in: asked } }, select: { id: true } })).map((a) => a.id));
      for (const id of asked) if (!taken.has(id)) keepIds.add(id);
    }
    const attemptRows = (technical?.attempts ?? []).map(({ id, ...a }, i) => {
      const keep = id != null && keepIds.delete(id); // una sola vez: un id repetido no choca
      return { ...a, ...(keep ? { id } : {}), order: i + 1 };
    });
    if (opts.replace) {
      // Editar = sustituir conservando el id: el detalle (series, intentos,
      // intervalos) se recrea entero y las marcas de esta sesión se recalculan.
      await tx.personalRecord.deleteMany({ where: { userId, sessionId: opts.replace.id } });
      await tx.trainingSession.delete({ where: { id: opts.replace.id } });
    }
    const created = await tx.trainingSession.create({
      data: {
        id: opts.replace?.id ?? opts.id,
        userId,
        clientId: opts.replace ? null : (input.clientId ?? null),
        plannedById,
        cycleId: input.cycleId ?? null,
        // Editar o recuperar no cambia el origen: lo importado sigue siendo privado de su dueña
        source: opts.keep?.source ?? null,
        externalId: opts.keep?.externalId ?? null,
        date,
        startedAt: input.startedAt ? new Date(input.startedAt) : null,
        type: input.type,
        discipline: input.discipline ?? null,
        status: input.status,
        // v3.8 AT6 · hora de cierre (base de los avisos de dolor): al pasar a hecha, solo si es de hoy o de ayer y no es una
        // carga masiva (restaurar, importar historial); editar una ya cerrada conserva la hora
        closedAt: counts ? (opts.keep?.closedAt !== undefined ? opts.keep.closedAt : !opts.skipLoads && toIsoDay(date) >= toIsoDay(addDays(today(), -1)) ? new Date() : null) : null,
        title: input.title ?? null,
        durationSec: input.durationSec ?? null,
        sessionRpe: input.sessionRpe ?? null,
        kcal: input.kcal ?? null,
        notes: input.notes ?? null,
        tags: [...new Set(input.tags ?? [])],
        feelings: input.feelings?.length ? input.feelings : Prisma.DbNull,
        zoneFatigue: input.zoneFatigue && Object.keys(input.zoneFatigue).length ? input.zoneFatigue : Prisma.DbNull,
        tss: counts ? tssResult.tss : null,
        tssMethod: counts ? (tssResult.method as TssMethod | null) : null,
        tssComputedAt: counts && tssResult.tss != null ? new Date() : null,
        track: track
          ? {
              create: {
                modality: track.modality,
                surface: track.surface ?? null,
                distanceM: track.distanceM ?? null,
                movingTimeSec: track.movingTimeSec ?? null,
                ...paces,
                hrAvg: track.hrAvg ?? null,
                hrMax: track.hrMax ?? null,
                elevationGainM: track.elevationGainM ?? null,
                avgCadence: track.avgCadence ?? null,
                temperatureC: track.temperatureC ?? null,
                hrZoneSeconds: track.hrZoneSeconds,
                intervals: { create: track.intervals.map((iv, i) => ({ ...iv, order: i + 1 })) },
              },
            }
          : undefined,
        technical: technical
          ? {
              create: {
                event: technical.event,
                implementWeightG: technical.implementWeightG ?? null,
                implementModel: technical.implementModel ?? null,
                poleLengthCm: technical.poleLengthCm ?? null,
                poleFlex: technical.poleFlex ?? null,
                approachType: technical.approachType ?? null,
                approachSteps: technical.approachSteps ?? null,
                windMs: technical.windMs ?? null,
                isCompetition: technical.isCompetition,
                focus: technical.focus ?? null,
                cue: technical.cue ?? null,
                videoTotal: technical.videoTotal ?? null,
                videoElbowOk: technical.videoElbowOk ?? null,
                videoHeadOk: technical.videoHeadOk ?? null,
                quickCounts: technical.quickCounts && Object.values(technical.quickCounts).some((n) => n) ? technical.quickCounts : Prisma.DbNull,
                bestMarkM,
                attempts: { create: attemptRows },
              },
            }
          : undefined,
        strength: strength
          ? {
              create: {
                bodyWeightKg: bodyWeight,
                tonnageKg: tonnageKg(strengthSets, bodyWeight),
                sets: {
                  create: strengthSets.map((s, i) => ({
                    exerciseId: s.exerciseId,
                    order: i + 1,
                    setIndex: strengthSets.slice(0, i + 1).filter((x) => x.exerciseId === s.exerciseId).length,
                    reps: s.reps,
                    weightKg: s.weightKg,
                    rpe: s.rpe ?? null,
                    rir: s.rir ?? null,
                    isWarmup: s.isWarmup,
                    isFailure: s.isFailure,
                    tempo: s.tempo ?? null,
                    restSec: s.restSec ?? null,
                    velocityMs: s.velocityMs ?? null,
                    suggestedKg: s.suggestedKg ?? null,
                    est1RmKg: s.est1RmKg,
                    notes: s.notes ?? null,
                    setType: s.setType ?? null,
                    clusterReps: s.clusterReps ?? null,
                    clusterRestSec: s.clusterRestSec ?? null,
                    groupKey: s.groupKey ?? null,
                  })),
                },
              },
            }
          : undefined,
      },
    });

    // El vídeo de un intento que ya no está queda «sin intento» en la sesión: ni se borra ni pasa a otro.
    if (opts.replace) {
      const kept = attemptRows.flatMap((a) => ("id" in a && a.id ? [a.id] : []));
      await tx.throwVideo.updateMany({ where: { userId, sessionId: opts.replace.id, attemptId: { not: null, notIn: kept } }, data: { attemptId: null } });
    }

    const prs = counts
      ? await detectPersonalRecords(tx, userId, created.id, date, {
          technical: technical && bestMarkM != null ? { ...technical, bestMarkM } : null,
          strengthSets,
          // Solo series escritas a mano (las importadas no traen series); natación y ciclismo no son «pruebas».
          trackTimes: track && ["SPRINT", "HURDLES", "RUN"].includes(track.modality) ? bestTimesByDistance(track.intervals) : [],
          isCompetition: false,
        })
      : [];
    return { ...created, newPersonalRecords: prs };
    })
    .catch(async (err) => {
      // Dos reenvíos a la vez del mismo registro sin conexión: gana el primero
      if (input.clientId && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const dup = await prisma.trainingSession.findUnique({ where: { userId_clientId: { userId, clientId: input.clientId } } });
        if (dup) return { ...dup, newPersonalRecords: [] };
      }
      throw err;
    });

  // Al editar, la carga cambia desde la fecha más antigua (la sesión pudo cambiar de día o de estado).
  if (opts.skipLoads) {
    // El recálculo lo hace quien llama, una sola vez desde la fecha más antigua.
  } else if (opts.replace) await recomputeDailyLoads(userId, opts.replace.date < date ? opts.replace.date : date);
  else if (counts) await recomputeDailyLoads(userId, date);
  // Condiciones de la pista (Open-Meteo) en segundo plano: no retrasa el guardado.
  if (technical && counts) void attachConditions(userId, session.id, date, input.startedAt);
  return { ...session, tssCandidates: tssResult.candidates };
}

/** Lo que hace falta leer de una sesión guardada para calcular su TSS. */
const TSS_INCLUDE = {
  track: true,
  technical: { select: { _count: { select: { attempts: true } } } },
  strength: { include: { sets: { include: { exercise: { select: { bodyweightFactor: true } } } } } },
} satisfies Prisma.TrainingSessionInclude;
type StoredForTss = Prisma.TrainingSessionGetPayload<{ include: typeof TSS_INCLUDE }>;

function storedTss(s: StoredForTss, sex: Parameters<typeof computeSessionTss>[0]["sex"], thresholds: Thresholds | null) {
  return computeSessionTss({
    type: s.type,
    durationSec: s.durationSec,
    sessionRpe: s.sessionRpe,
    sex,
    thresholds,
    track: s.track,
    technical: s.technical ? { attempts: s.technical._count.attempts } : null,
    strength: s.strength ? { sets: s.strength.sets.map((x) => ({ ...x, bodyweightFactor: x.exercise.bodyweightFactor })), bodyWeightKg: s.strength.bodyWeightKg } : null,
  });
}

/**
 * v3.12 E6 · Cambia solo el resultado de una sesión (hecha / no hecha, RPE, duración, nota) sin tocar su detalle: a diferencia de
 * `updateTrainingSession` no la borra y recrea, así que no hace falta reenviar series ni intentos. Recalcula TSS y PMC. Al dejar de
 * estar hecha se quitan las marcas que salieron de ella (las que tuviera la sesión como hecha ya no existen).
 */
export async function setSessionOutcome(userId: string, id: string, data: { status: "PLANNED" | "COMPLETED" | "SKIPPED"; sessionRpe: number | null; durationSec: number | null; notes: string | null }) {
  const s = await prisma.trainingSession.findFirst({ where: { id, userId }, include: TSS_INCLUDE });
  if (!s) throw new ApiError(404, "Sesión no encontrada");
  const done = data.status === "COMPLETED";
  const [profile, thresholds] = await Promise.all([prisma.athleteProfile.findUnique({ where: { userId }, select: { sex: true } }), thresholdsAt(userId, s.date)]);
  const tss = !done ? { tss: null, method: null } : s.tssMethod === "MANUAL" ? { tss: s.tss, method: "MANUAL" as const } : storedTss({ ...s, ...data }, profile?.sex, thresholds);
  await prisma.$transaction([
    ...(done ? [] : [prisma.personalRecord.deleteMany({ where: { userId, sessionId: id } })]),
    prisma.trainingSession.update({ where: { id }, data: { ...data, tss: tss.tss, tssMethod: tss.method as TssMethod | null, tssComputedAt: tss.tss != null ? new Date() : null } }),
  ]);
  if (done || s.status === "COMPLETED") await recomputeDailyLoads(userId, s.date);
  return { status: data.status, tss: tss.tss };
}

/**
 * Recalcula el TSS de las sesiones completadas desde `from` con los umbrales
 * vigentes en el día de cada una (útil tras registrar umbrales con fecha
 * pasada). El TSS manual se respeta. Después rehace la serie PMC.
 */
export async function recomputeSessionsTss(userId: string, from?: Date) {
  const [profile, thresholdRows, sessions] = await Promise.all([
    prisma.athleteProfile.findUnique({ where: { userId }, select: { sex: true } }),
    prisma.thresholdHistory.findMany({ where: { userId }, orderBy: { effectiveFrom: "asc" } }),
    prisma.trainingSession.findMany({
      where: { userId, status: "COMPLETED", date: from ? { gte: dateOnly(from) } : undefined },
      orderBy: { date: "asc" },
      include: TSS_INCLUDE,
    }),
  ]);
  const thresholdsOn = (d: Date) => thresholdRows.findLast((t) => t.effectiveFrom <= d) ?? null;

  let changed = 0;
  let changedVisible = 0;
  for (const s of sessions) {
    if (s.tssMethod === "MANUAL") continue;
    const r = storedTss(s, profile?.sex, thresholdsOn(s.date));
    if (r.tss !== s.tss || r.method !== s.tssMethod) {
      await prisma.trainingSession.update({
        where: { id: s.id },
        data: { tss: r.tss, tssMethod: r.method as TssMethod | null, tssComputedAt: new Date() },
      });
      changed++;
      if (!isPrivateSource(s.source)) changedVisible++;
    }
  }
  if (sessions.length) await recomputeDailyLoads(userId, sessions[0].date);
  // `visible*`: lo que puede ver otra persona (sin Strava); la ruta devuelve solo esto a una entrenadora.
  return { sessions: sessions.length, changed, visibleSessions: sessions.filter((s) => !isPrivateSource(s.source)).length, visibleChanged: changedVisible };
}

/** Sustituye una sesión existente por `input` (mismo id; conserva quién la planificó). */
export async function updateTrainingSession(userId: string, id: string, input: CreateSessionInput) {
  const existing = await prisma.trainingSession.findFirst({ where: { id, userId }, select: { date: true, plannedById: true, cycleId: true, source: true, externalId: true, kcal: true, closedAt: true, status: true } });
  if (!existing) throw new ApiError(404, "Sesión no encontrada");
  // El formulario no envía el ciclo: si no viene, se conserva (p. ej. el microciclo del plan importado).
  const withCycle = { ...input, ...(input.cycleId === undefined ? { cycleId: existing.cycleId } : {}), ...(input.kcal === undefined ? { kcal: existing.kcal } : {}) };
  return createTrainingSession(userId, existing.plannedById, withCycle, { replace: { id, date: existing.date }, keep: { source: existing.source, externalId: existing.externalId, closedAt: existing.status === "COMPLETED" ? existing.closedAt : undefined } });
}

async function detectPersonalRecords(
  tx: Prisma.TransactionClient,
  userId: string,
  sessionId: string,
  date: Date,
  data: PrCandidates,
) {
  const created = [];
  if (data.technical) {
    const t = data.technical;
    const prev = await tx.personalRecord.findFirst({
      where: {
        userId,
        kind: "TECHNICAL_MARK",
        technicalEvent: t.event,
        implementWeightG: t.implementWeightG ?? null,
      },
      orderBy: { value: "desc" },
    });
    if (!prev || t.bestMarkM > prev.value) {
      created.push(
        await tx.personalRecord.create({
          data: {
            userId,
            sessionId,
            kind: "TECHNICAL_MARK",
            technicalEvent: t.event,
            implementWeightG: t.implementWeightG ?? null,
            value: t.bestMarkM,
            isCompetition: t.isCompetition,
            achievedOn: date,
          },
        }),
      );
    }
  }

  for (const bt of data.trackTimes) {
    const prev = await tx.personalRecord.findFirst({
      where: { userId, kind: "TRACK_TIME", trackDistanceM: bt.distanceM },
      orderBy: { value: "asc" },
    });
    if (!prev || bt.timeSec < prev.value) {
      created.push(
        await tx.personalRecord.create({
          data: { userId, sessionId, kind: "TRACK_TIME", trackDistanceM: bt.distanceM, value: bt.timeSec, isCompetition: data.isCompetition, achievedOn: date },
        }),
      );
    }
  }

  const bestByExercise = new Map<string, { value: number; estimated: boolean }>();
  for (const s of data.strengthSets) {
    if (s.est1RmKg == null) continue;
    const estimated = !(s.reps === 1 && repsInReserve(s) === 0);
    const cur = bestByExercise.get(s.exerciseId);
    if (!cur || s.est1RmKg > cur.value) bestByExercise.set(s.exerciseId, { value: s.est1RmKg, estimated });
  }
  for (const [exerciseId, best] of bestByExercise) {
    const prev = await tx.personalRecord.findFirst({
      where: { userId, kind: "ONE_RM", exerciseId },
      orderBy: { value: "desc" },
    });
    if (!prev || best.value > prev.value) {
      created.push(
        await tx.personalRecord.create({
          data: {
            userId,
            sessionId,
            kind: "ONE_RM",
            exerciseId,
            value: Math.round(best.value * 10) / 10,
            isEstimated: best.estimated,
            achievedOn: date,
          },
        }),
      );
    }
  }
  return created;
}

/**
 * Recalcula DailyLoad desde `from` hasta hoy (o la última sesión si es futura).
 * Parte de la fila del día anterior como semilla; si no existe, desde 0 y
 * desde la primera sesión del atleta. Después refresca el readiness del rango
 * porque depende del TSB.
 */
export async function recomputeDailyLoads(userId: string, from: Date): Promise<void> {
  // v3.2 J · Dos guardados a la vez de la misma usuaria (reenvío sin conexión desde dos pestañas, o
  // una sesión y su comentario) chocaban en `DailyLoad_userId_date_key` (500). Un candado por usuaria
  // dentro de la transacción los pone en fila, y cada uno lee lo ya confirmado por el anterior.
  const range = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dailyload:${userId}`}, 0))`;
      return recomputeLocked(tx, userId, from);
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
  // El readiness depende del TSB: el del rango es el que se acaba de escribir (sin releerlo).
  if (range) await refreshReadinessRange(userId, range.start, range.end, { tsbByDay: range.tsbByDay });
}

async function recomputeLocked(db: Prisma.TransactionClient, userId: string, from: Date) {
  const profile = await db.athleteProfile.findUnique({ where: { userId } });
  const seedRow = await db.dailyLoad.findUnique({
    where: { userId_date: { userId, date: addDays(dateOnly(from), -1) } },
  });

  const first = await db.trainingSession.findFirst({
    where: { userId, status: "COMPLETED", tss: { not: null } },
    orderBy: { date: "asc" },
    select: { date: true },
  });
  if (!first) {
    await db.dailyLoad.deleteMany({ where: { userId } });
    return null;
  }
  let start = dateOnly(from);
  if (!seedRow && first.date < start) start = first.date;

  const last = await db.trainingSession.findFirst({
    where: { userId, status: "COMPLETED" },
    orderBy: { date: "desc" },
    select: { date: true },
  });
  const now = today();
  const end = last && last.date > now ? last.date : now;

  const sums = await db.trainingSession.groupBy({
    by: ["date"],
    where: { userId, status: "COMPLETED", tss: { not: null }, date: { gte: start, lte: end } },
    _sum: { tss: true },
  });

  const series = computePmc(
    sums.map((s) => ({ date: s.date, tss: s._sum.tss ?? 0 })),
    {
      start,
      end,
      ctlDays: profile?.ctlTimeConstant ?? 42,
      atlDays: profile?.atlTimeConstant ?? 7,
      seed: seedRow ? { ctl: seedRow.ctl, atl: seedRow.atl } : undefined,
      historyStart: first.date,
    },
  );

  await db.dailyLoad.deleteMany({ where: { userId, date: { gte: start } } });
  await db.dailyLoad.createMany({
    data: series.map((d) => ({ userId, date: dateOnly(d.date), tss: d.tss, ctl: d.ctl, atl: d.atl, tsb: d.tsb, acwr: d.acwr })),
  });
  return { start, end, tsbByDay: new Map(series.map((d) => [d.date, d.tsb])) };
}

/** Garantiza que la serie llega hasta hoy (los días sin entreno también hacen decaer la fatiga). */
export async function ensureLoadsUpToDate(userId: string): Promise<void> {
  const latest = await prisma.dailyLoad.findFirst({ where: { userId }, orderBy: { date: "desc" } });
  const now = today();
  if (!latest) {
    await recomputeDailyLoads(userId, now);
  } else if (latest.date < now) {
    await recomputeDailyLoads(userId, addDays(latest.date, 1));
  }
}

export async function deleteTrainingSession(userId: string, id: string): Promise<void> {
  const s = await prisma.trainingSession.findFirst({ where: { id, userId }, select: { date: true } });
  if (!s) throw new ApiError(404, "Sesión no encontrada");
  // Las marcas conseguidas en esta sesión desaparecen con ella (la FK es SET NULL).
  await prisma.$transaction([
    prisma.personalRecord.deleteMany({ where: { userId, sessionId: id } }),
    prisma.trainingSession.delete({ where: { id } }),
  ]);
  await recomputeDailyLoads(userId, s.date);
}

// ---------------------------------------------------------------------------
// Recuperación y readiness
// ---------------------------------------------------------------------------

const BASELINE_DAYS = 60;

export async function upsertRecovery(userId: string, input: RecoveryInput) {
  const date = dateOnly(input.date);
  const { date: _omit, ...data } = input;
  void _omit;
  await prisma.recoveryMetrics.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, ...data },
    update: data,
  });
  if (input.bodyWeightKg) {
    await prisma.athleteProfile.upsert({
      where: { userId },
      create: { userId, bodyWeightKg: input.bodyWeightKg },
      update: { bodyWeightKg: input.bodyWeightKg },
    });
  }
  await ensureLoadsUpToDate(userId);
  return refreshReadiness(userId, date);
}

type RecoveryRow = Awaited<ReturnType<typeof prisma.recoveryMetrics.findMany>>[number];

/** Readiness de una fila con su historia (días previos en orden de fecha) y el TSB del día. Mismo cálculo en los dos caminos. */
function readinessData(row: RecoveryRow, history: Array<{ hrvRmssdMs: number | null; hrvSdnnMs: number | null; restingHr: number | null }>, tsb: number | null) {
  const result = computeReadiness({
    ...row,
    tsb,
    hrvHistory: history.flatMap((h) => (h.hrvRmssdMs != null ? [h.hrvRmssdMs] : [])),
    hrvSdnnHistory: history.flatMap((h) => (h.hrvSdnnMs != null ? [h.hrvSdnnMs] : [])),
    restingHrHistory: history.flatMap((h) => (h.restingHr != null ? [h.restingHr] : [])),
  });
  return { readinessScore: result.score, readinessParts: { ...result.parts, label: result.label, ...result.context } };
}

/** Recalcula y guarda el readiness de un día usando la línea base de los 60 días previos. */
export async function refreshReadiness(userId: string, date: Date) {
  const [row, history, load] = await Promise.all([
    prisma.recoveryMetrics.findUnique({ where: { userId_date: { userId, date } } }),
    prisma.recoveryMetrics.findMany({
      where: { userId, date: { gte: addDays(date, -BASELINE_DAYS), lt: date } },
      // Orden fijo: la media y la desviación en coma flotante dependen del orden de la suma (igual que en el lote).
      orderBy: { date: "asc" },
      select: { hrvRmssdMs: true, hrvSdnnMs: true, restingHr: true },
    }),
    prisma.dailyLoad.findUnique({ where: { userId_date: { userId, date } } }),
  ]);
  if (!row) return null;

  const data = readinessData(row, history, load?.tsb ?? null);
  return prisma.recoveryMetrics.update({
    where: { id: row.id },
    data: { readinessScore: data.readinessScore, readinessParts: data.readinessParts as Prisma.InputJsonValue },
  });
}

const READINESS_BATCH = 1000;

/**
 * O4 · readiness de todos los días con recuperación en `[from, to]` (o solo de `dates`) en lote:
 * 1 lectura de recuperación (con los 60 días previos de línea base), 1 de carga (ninguna si se pasa
 * `tsbByDay`) y 1 UPDATE por cada 1000 días. Mismo resultado que `refreshReadiness` día a día.
 */
export async function refreshReadinessRange(
  userId: string,
  from: Date,
  to: Date,
  opts: { dates?: Date[]; tsbByDay?: Map<string, number> } = {},
): Promise<number> {
  const start = dateOnly(from);
  const end = dateOnly(to);
  const rows = await prisma.recoveryMetrics.findMany({
    where: { userId, date: { gte: addDays(start, -BASELINE_DAYS), lte: end } },
    orderBy: { date: "asc" },
  });
  const only = opts.dates ? new Set(opts.dates.map((d) => toIsoDay(d))) : null;
  const targets = rows.filter((r) => r.date >= start && (!only || only.has(toIsoDay(r.date))));
  if (!targets.length) return 0;

  let tsbByDay = opts.tsbByDay;
  if (!tsbByDay) {
    const loads = await prisma.dailyLoad.findMany({
      where: { userId, date: { gte: targets[0].date, lte: targets.at(-1)!.date } },
      select: { date: true, tsb: true },
    });
    tsbByDay = new Map(loads.map((l) => [toIsoDay(l.date), l.tsb]));
  }

  // Historia de cada día = filas con fecha en [día − 60, día), en orden de fecha (ventana deslizante sobre `rows`).
  const updates: Array<{ id: string; score: number | null; parts: string }> = [];
  let lo = 0;
  let hi = 0;
  for (const row of targets) {
    const baseFrom = addDays(row.date, -BASELINE_DAYS);
    while (rows[lo].date < baseFrom) lo++;
    while (rows[hi].date < row.date) hi++;
    const data = readinessData(row, rows.slice(lo, hi), tsbByDay.get(toIsoDay(row.date)) ?? null);
    updates.push({ id: row.id, score: data.readinessScore, parts: JSON.stringify(data.readinessParts) });
  }

  for (let i = 0; i < updates.length; i += READINESS_BATCH) {
    const part = updates.slice(i, i + READINESS_BATCH);
    await prisma.$executeRaw`
      UPDATE "RecoveryMetrics" AS r
      SET "readinessScore" = v.score, "readinessParts" = v.parts::jsonb, "updatedAt" = now()
      FROM unnest(${part.map((u) => u.id)}::text[], ${part.map((u) => u.score)}::float8[], ${part.map((u) => u.parts)}::text[]) AS v(id, score, parts)
      WHERE r.id = v.id AND r."userId" = ${userId}`;
  }
  return updates.length;
}

/** Serie combinada para la gráfica PMC + panel de recuperación. */
export async function getPerformanceSeries(userId: string, days: number) {
  await ensureLoadsUpToDate(userId);
  const end = today();
  const start = addDays(end, -(days - 1));
  const [loads, recovery] = await Promise.all([
    prisma.dailyLoad.findMany({
      where: { userId, date: { gte: start, lte: end } },
      orderBy: { date: "asc" },
      select: { date: true, tss: true, ctl: true, atl: true, tsb: true, acwr: true },
    }),
    prisma.recoveryMetrics.findMany({
      where: { userId, date: { gte: start, lte: end } },
      orderBy: { date: "asc" },
      select: {
        date: true,
        readinessScore: true,
        hrvRmssdMs: true,
        sleepHours: true,
        restingHr: true,
        doms: true,
      },
    }),
  ]);

  // Un punto por día del rango (aunque no haya datos) para que el eje X sea el pedido.
  const byDay = new Map<string, Record<string, unknown>>();
  for (let d = start; d <= end; d = addDays(d, 1)) byDay.set(toIsoDay(d), { date: toIsoDay(d) });
  for (const l of loads) byDay.set(toIsoDay(l.date), { ...l, date: toIsoDay(l.date) });
  for (const r of recovery) {
    const key = toIsoDay(r.date);
    byDay.set(key, { ...(byDay.get(key) ?? { date: key }), ...r, date: key });
  }
  const series = [...byDay.values()];
  const latest = loads.at(-1) ?? null;
  const weekAgo = loads.length >= 8 ? loads[loads.length - 8] : null;
  return {
    range: { start: toIsoDay(start), end: toIsoDay(end), days },
    series,
    current: latest
      ? {
          ctl: latest.ctl,
          atl: latest.atl,
          tsb: latest.tsb,
          acwr: latest.acwr,
          rampRate: weekAgo ? Math.round((latest.ctl - weekAgo.ctl) * 100) / 100 : null,
          readiness: recovery.at(-1)?.readinessScore ?? null,
        }
      : null,
  };
}
