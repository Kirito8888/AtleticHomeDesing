import "server-only";

import { ApiError } from "@/lib/api";
import { type CurrentUser, resolveAthleteId } from "@/lib/auth/session";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { formatNum, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { summarizeTests, testDefinition } from "@/lib/training/physical-tests";
import { getPerformanceSeries, setSessionOutcome } from "@/lib/training/service";
import type { TechnicalEvent } from "@/generated/prisma/client";

import { ownedFicha } from "./portfolio";
import { fichaCompliance, groupMarks, type MarkRow } from "./tracking";
import type { MarkInput, SessionOutcome } from "./tracking-schema";

/**
 * v3.12 E6 · Seguimiento de una atleta sin cuenta: lo anota su entrenadora. **Solo fichas propias**: ajena o una atleta con cuenta
 * → 404 (lo suyo lo anota ella); archivada o con el tratamiento limitado → 403. Nada de salud: los esquemas son `strict`.
 */
export async function writableFicha(user: CurrentUser, id: string): Promise<string> {
  await ownedFicha(user, id);
  return resolveAthleteId(user, id, "SESSIONS", "write");
}

const notFuture = (iso: string) => {
  if (iso > toIsoDay(today())) throw new ApiError(400, "La fecha no puede ser futura");
};

/** Hecha / no hecha / por anotar, con RPE, duración y nota opcionales. Lo que no viene se conserva; sin RPE = sin dato. */
export async function trackSession(user: CurrentUser, fichaId: string, sessionId: string, b: SessionOutcome) {
  const userId = await writableFicha(user, fichaId);
  const s = await prisma.trainingSession.findFirst({ where: { id: sessionId, userId }, select: { date: true, status: true, sessionRpe: true, durationSec: true, notes: true } });
  if (!s) throw new ApiError(404, "Sesión no encontrada");
  const status = b.status ?? s.status;
  if (status !== "PLANNED" && toIsoDay(s.date) > toIsoDay(today())) throw new ApiError(400, "La sesión aún no ha llegado: solo se anota lo de hoy o lo pasado");
  const done = status === "COMPLETED";
  if (!done && (b.rpe != null || b.durationMin != null)) throw new ApiError(400, "El RPE y la duración son de una sesión hecha");
  // Al deshacer o marcarla «no hecha» vuelve la duración del plan (si la hay): la anotada ya no describe nada
  const planned = !done && s.status === "COMPLETED" ? await prisma.planDay.findFirst({ where: { userId, sessionId }, select: { durationMin: true } }) : null;
  return setSessionOutcome(userId, sessionId, {
    status,
    sessionRpe: done ? (b.rpe === undefined ? s.sessionRpe : b.rpe) : null,
    durationSec: b.durationMin === undefined ? (planned?.durationMin ? planned.durationMin * 60 : s.durationSec) : b.durationMin === null ? null : b.durationMin * 60,
    notes: b.note === undefined ? s.notes : b.note || null,
  });
}

/** Marca anotada a mano (sin sesión). No lleva el nombre de la competición: marca + fecha + lugar permiten identificar a la atleta. */
export async function addMark(user: CurrentUser, fichaId: string, m: MarkInput) {
  const userId = await writableFicha(user, fichaId);
  notFuture(m.date);
  return prisma.personalRecord.create({
    data: {
      userId,
      kind: m.kind,
      value: m.value,
      isCompetition: m.competition,
      achievedOn: dateOnly(m.date),
      ...(m.kind === "TRACK_TIME" ? { trackDistanceM: m.distanceM } : { technicalEvent: m.event as TechnicalEvent, implementWeightG: m.implementWeightG ?? null }),
    },
    select: { id: true },
  });
}

/** Borra una marca anotada a mano; las que salen de una sesión se corrigen en la sesión. */
export async function deleteMark(user: CurrentUser, fichaId: string, markId: string) {
  const userId = await writableFicha(user, fichaId);
  const { count } = await prisma.personalRecord.deleteMany({ where: { id: markId, userId, sessionId: null } });
  if (!count) throw new ApiError(404, "Marca no encontrada");
}

export async function addTest(user: CurrentUser, fichaId: string, t: Parameters<typeof testDefinition>[0]) {
  const userId = await writableFicha(user, fichaId);
  notFuture(t.date);
  return prisma.testResult.create({ data: { userId, ...testDefinition(t), value: t.value, date: dateOnly(t.date), notes: null }, select: { id: true } });
}

export async function deleteTest(user: CurrentUser, fichaId: string, testId: string) {
  const userId = await writableFicha(user, fichaId);
  const { count } = await prisma.testResult.deleteMany({ where: { id: testId, userId } });
  if (!count) throw new ApiError(404, "Resultado no encontrado");
}

/** Todo lo de la página de seguimiento. Quien llama ya ha comprobado que la ficha es suya y no está limitada (`pageFicha`). */
export async function fichaTracking(userId: string) {
  const now = today();
  const todayIso = toIsoDay(now);
  const [sessions, records, tests, perf] = await Promise.all([
    prisma.trainingSession.findMany({
      where: { userId, date: { gte: addDays(now, -34), lte: addDays(now, 7) } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: { id: true, date: true, title: true, type: true, status: true, sessionRpe: true, durationSec: true, notes: true, tss: true },
    }),
    prisma.personalRecord.findMany({ where: { userId, kind: { in: ["TECHNICAL_MARK", "TRACK_TIME"] } }, orderBy: { achievedOn: "desc" } }),
    prisma.testResult.findMany({ where: { userId }, orderBy: { date: "asc" } }),
    getPerformanceSeries(userId, 90),
  ]);
  const marks: MarkRow[] = records.map((r) => {
    const time = r.kind === "TRACK_TIME";
    const label = time ? `${formatNum(r.trackDistanceM ?? 0)} m` : `${TECHNICAL_EVENT_LABEL[r.technicalEvent!] ?? r.technicalEvent}${r.implementWeightG ? ` · ${formatNum(r.implementWeightG)} g` : ""}`;
    return { id: r.id, key: time ? `t:${r.trackDistanceM}` : `m:${r.technicalEvent}:${r.implementWeightG ?? ""}`, label, value: r.value, lowerIsBetter: time, date: toIsoDay(r.achievedOn), competition: r.isCompetition, fromSession: r.sessionId !== null };
  });
  const rows = sessions.map((s) => ({ ...s, date: toIsoDay(s.date) }));
  return {
    todayIso,
    // lo de hoy o pasado, de lo más reciente a lo más antiguo
    sessions: rows.filter((s) => s.date <= todayIso),
    compliance: fichaCompliance(rows, todayIso),
    marks: groupMarks(marks),
    tests: summarizeTests(tests.map((r) => ({ ...r, date: toIsoDay(r.date) }))),
    // solo la carga: una ficha no tiene recuperación
    load: { current: perf.current ? { ctl: perf.current.ctl, atl: perf.current.atl, tsb: perf.current.tsb } : null, series: perf.series.map((d) => ({ date: String(d.date), tss: d.tss as number | undefined, ctl: d.ctl as number | undefined, atl: d.atl as number | undefined, tsb: d.tsb as number | undefined })) },
  };
}
