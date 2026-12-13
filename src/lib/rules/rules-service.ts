import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { hrvWeekRangesMany } from "@/lib/planning/plan-import/hrv-weeks";
import { prisma } from "@/lib/prisma";
import { BODY_AREA_LABEL } from "@/lib/recovery/injury-rules";
import { clampPhase, protocolCapRules, protocolPhasesSchema } from "@/lib/recovery/return-protocol";
import { familyOf } from "@/lib/training/disciplines";
import { notFromStrava } from "@/lib/strava/policy";
import { dailySrpe } from "@/lib/training/load-metrics";
import { feelingSchema } from "@/lib/training/schemas";
import { type CapRule, countThrows, madridWeekOf, readThrowConfig, throwCapHits, throwWeeksBreakdown } from "@/lib/training/throw-count";

import type { CoachScope } from "@/generated/prisma/enums";
import { recoveryConsented } from "@/lib/coach/recovery-consent";

import { type DayCheck, evaluateRules, type FeelingCheck, type RuleAlert, staffAlerts, throwCap, type ThrowSession, type TrackLoad, weekOf, weeklyThrows } from "./engine";
import { activeRulesMany } from "./athlete-rules-service";
import { readPrefs } from "./prefs";

/** Pruebas que cuentan como lanzamientos (la pelota u otros implementos van en OTHER). */
const THROW_EVENTS = ["JAVELIN", "SHOT_PUT", "DISCUS", "HAMMER", "WEIGHT_THROW", "OTHER"] as const;
const JUMP_EVENTS = ["LONG_JUMP", "TRIPLE_JUMP", "HIGH_JUMP", "POLE_VAULT"] as const;

/** Agrupa por `userId` (las filas llevan el id para poder pedir a muchas personas en una consulta). */
function groupBy<T extends { userId: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.userId, [...(m.get(r.userId) ?? []), r]);
  return (id: string) => m.get(id) ?? [];
}

/** Entradas de las reglas de varias personas: mismas lecturas que `loadRuleInputs`, pero con `userId: { in }` (nº de consultas fijo). */
export async function loadRuleInputsMany(userIds: string[], day: string, days = 63) {
  const from = addDays(dateOnly(day), -days);
  const to = dateOnly(day);
  const [metrics, sessions, felt, recent, protocols, hrvRanges, profiles, trackRows] = await Promise.all([
    prisma.recoveryMetrics.findMany({
      where: { userId: { in: userIds }, date: { gte: from, lte: to } },
      select: { userId: true, date: true, squeezePain: true, heelPain: true, jumpCm: true, elbowSymptoms: true, bodyWeightKg: true, bodyFatPct: true, hrvRmssdMs: true, sleepHours: true },
    }),
    prisma.trainingSession.findMany({
      where: { userId: { in: userIds }, status: "COMPLETED", date: { gte: from, lte: to }, technical: { event: { in: [...THROW_EVENTS] } }, ...notFromStrava },
      orderBy: [{ date: "asc" }, { startedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        userId: true,
        date: true,
        technical: { select: { isCompetition: true, implementWeightG: true, quickCounts: true, videoTotal: true, videoElbowOk: true, videoHeadOk: true, attempts: { select: { kind: true, implementWeightG: true } } } },
      },
    }),
    prisma.trainingSession.findMany({
      where: { userId: { in: userIds }, status: "COMPLETED", date: { gte: addDays(to, -7), lte: to }, feelings: { not: Prisma.AnyNull }, ...notFromStrava },
      select: { userId: true, date: true, feelings: true },
    }),
    prisma.trainingSession.findMany({
      where: { userId: { in: userIds }, status: "COMPLETED", date: { gte: addDays(to, -6), lte: to }, ...notFromStrava },
      select: { userId: true, date: true, sessionRpe: true, durationSec: true },
    }),
    prisma.returnProtocol.findMany({ where: { userId: { in: userIds }, injury: { resolvedOn: null } }, orderBy: { updatedAt: "desc" }, select: { userId: true, phases: true, current: true } }),
    hrvWeekRangesMany(userIds),
    prisma.athleteProfile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, primaryDiscipline: true, primaryEvent: true, prefs: true } }),
    // Nunca lo importado de Strava: estos avisos llegan a la entrenadora y a la IA (`notFromStrava`)
    prisma.trainingSession.findMany({
      where: { userId: { in: userIds }, status: "COMPLETED", date: { gte: from, lte: to }, AND: [notFromStrava, { OR: [{ track: { isNot: null } }, { technical: { event: { in: [...JUMP_EVENTS] } } }] }] },
      select: {
        userId: true,
        date: true,
        track: { select: { modality: true, distanceM: true, intervals: { select: { distanceM: true } } } },
        technical: { select: { event: true, isCompetition: true, implementWeightG: true, quickCounts: true, attempts: { select: { kind: true, implementWeightG: true } } } },
      },
    }),
  ]);
  const of = {
    metrics: groupBy(metrics),
    sessions: groupBy(sessions),
    felt: groupBy(felt),
    recent: groupBy(recent),
    protocols: groupBy(protocols),
    profiles: groupBy(profiles),
    trackRows: groupBy(trackRows),
  };
  return new Map(
    userIds.map((id) => {
      const loads = dailySrpe(of.recent(id).map((s) => ({ ...s, date: toIsoDay(s.date) })), toIsoDay(to));
      const protocol = of.protocols(id)[0]; // ya vienen por `updatedAt` descendente: la primera es la más reciente
      const phases = protocol ? protocolPhasesSchema.safeParse(protocol.phases) : null;
      // AT2 · la fase es la columna `current` (solo «Aceptar» la mueve), no la derivada de los criterios
      const returnProtocol = phases?.success ? (() => { const ph = phases.data[clampPhase(phases.data, protocol.current)]; return { phase: ph.name, caps: protocolCapRules(ph) }; })() : null;
      const feelings: FeelingCheck[] = of.felt(id).flatMap((s) => {
        const r = feelingSchema.array().safeParse(s.feelings);
        return r.success ? r.data.map((f) => ({ date: toIsoDay(s.date), area: f.area, label: BODY_AREA_LABEL[f.area], pain: f.pain })) : [];
      });
      const checks: DayCheck[] = of.metrics(id).map((m) => ({
        date: toIsoDay(m.date),
        squeezePain: m.squeezePain,
        heelPain: m.heelPain,
        jumpCm: m.jumpCm,
        elbowSymptoms: m.elbowSymptoms,
        bodyWeightKg: m.bodyWeightKg,
        bodyFatPct: m.bodyFatPct,
        hrvRmssdMs: m.hrvRmssdMs,
        sleepHours: m.sleepHours,
      }));
      const profile = of.profiles(id)[0];
      const config = readThrowConfig(readPrefs(profile?.prefs).throwCount);
      const throws: ThrowSession[] = of.sessions(id).map((s, order) => {
        const t = s.technical!;
        const count = countThrows(t, config);
        return {
          id: s.id,
          order,
          count,
          date: toIsoDay(s.date),
          throws: count.total,
          videoTotal: t.videoTotal,
          videoElbowOk: t.videoElbowOk,
          videoHeadOk: t.videoHeadOk,
        };
      });
      const family = familyOf(profile?.primaryDiscipline, profile?.primaryEvent);
      const trackLoads: TrackLoad[] = of.trackRows(id).map((s) => {
        const sets = s.track && (s.track.modality === "SPRINT" || s.track.modality === "HURDLES") ? s.track.intervals.reduce((a, i) => a + (i.distanceM ?? 0), 0) : 0;
        const t = s.technical && (JUMP_EVENTS as readonly string[]).includes(s.technical.event) ? s.technical : null;
        return {
          date: toIsoDay(s.date),
          fastM: sets,
          runKm: s.track?.modality === "RUN" ? (s.track.distanceM ?? 0) / 1000 : 0,
          // Saltos: todo intento cuenta (el «qué cuenta» de AT3 es de lanzamientos)
          jumps: t ? countThrows(t, null).total : 0,
        };
      });
      const hrvWeeks = [...new Set((hrvRanges.get(id) ?? []).flatMap((r) => [weekOf(r.start), weekOf(r.end)]))];
      return [id, { checks, throws, feelings, loads, returnProtocol, hrvWeeks, family, trackLoads, throwConfigured: config != null, throwKinds: config?.kinds ?? null }] as const;
    }),
  );
}

export async function loadRuleInputs(userId: string, day: string, days = 63) {
  return (await loadRuleInputsMany([userId], day, days)).get(userId)!;
}

/** Avisos de hoy según «Mis reglas» (para la dueña: título y mensaje completos). */
export async function rulesToday(userId: string, day: string): Promise<RuleAlert[]> {
  return (await rulesTodayMany([userId], day)).get(userId)!;
}

/**
 * Avisos de hoy de varias personas con un nº fijo de consultas. Sin `viewer` = cada una ve los suyos.
 * Con `viewer` (entrenadora o club: los ámbitos de `readableScopes`), Puerta 0.4: solo el título sin umbral,
 * los de dolor o síntomas solo con `RECOVERY` + `COACH_RECOVERY` (se comprueba de nuevo aquí), los de
 * recuperación con `RECOVERY` y los de carga con `LOAD`.
 */
export async function rulesTodayMany(userIds: string[], day: string, viewer?: { scopes: Map<string, Set<CoachScope>> }): Promise<Map<string, RuleAlert[]>> {
  if (!userIds.length) return new Map();
  const [rules, inputs, consented] = await Promise.all([activeRulesMany(userIds), loadRuleInputsMany(userIds, day), viewer ? recoveryConsented(userIds) : Promise.resolve(null)]);
  return new Map(
    userIds.map((id) => {
      const all = evaluateRules({ today: day, rules: rules.get(id) ?? [], ...inputs.get(id)! });
      if (!viewer) return [id, all] as const;
      const s = viewer.scopes.get(id);
      return [id, staffAlerts(all, { recovery: Boolean(s?.has("RECOVERY")), recoveryConsent: Boolean(consented?.has(id)), load: Boolean(s?.has("LOAD")) })] as const;
    }),
  );
}

/**
 * Lanzamientos por semana (lunes-domingo, día de Madrid) con el desglose por tipo y el tope (para la vista semanal).
 * Tope: el semanal absoluto de AT3 (`throw-cap-week`, solo con «qué cuenta» configurado) y, si no, el relativo
 * (`throw-cap`). Sin regla activa no hay tope.
 */
export async function throwWeeks(userId: string, day: string, n = 5) {
  const [rules, inputs] = await Promise.all([activeRulesMany([userId]), loadRuleInputs(userId, day, n * 7 + 7)]);
  const mine = rules.get(userId) ?? [];
  const weeks = throwWeeksBreakdown(
    inputs.throws.flatMap((s) => (s.count ? [{ date: s.date, count: s.count }] : [])),
    day,
    n,
  );
  const protoWeek = inputs.returnProtocol?.caps?.find((r) => r.kind === "throw-cap-week");
  const week = inputs.throwConfigured ? mine.find((r) => r.kind === "throw-cap-week") : undefined;
  const ratio = mine.find((r) => r.kind === "throw-cap");
  const cap = protoWeek ? protoWeek.params.max : week && week.kind === "throw-cap-week" ? week.params.max : ratio && ratio.kind === "throw-cap" ? throwCap(weeklyThrows(inputs.throws, day, n), ratio.params.ratio) : null;
  return { weeks, cap, configured: inputs.throwConfigured, counted: inputs.throwKinds };
}

/**
 * AT3 · avisos de tope para UNA sesión (se pintan en la propia sesión que lo supera). Solo de la dueña; sin
 * «qué cuenta» configurado o sin reglas de tope activas, nada.
 */
export async function throwCapForSession(userId: string, sessionId: string, sessionDay: string) {
  // Toda la semana de la sesión (lunes-domingo): hasta su domingo
  const sunday = toIsoDay(addDays(dateOnly(madridWeekOf(sessionDay)), 6));
  const [rules, inputs] = await Promise.all([activeRulesMany([userId]), loadRuleInputs(userId, sunday, 7)]);
  // AT2 · con vuelta tras lesión activa, los topes de su fase sustituyen a los de AT3 del mismo tipo
  const protoCaps = inputs.returnProtocol?.caps ?? [];
  const overridden = new Set(protoCaps.map((r) => r.kind));
  const ruleCaps = (rules.get(userId) ?? []).filter((r) => (r.kind === "throw-cap-session" || r.kind === "throw-cap-week") && !overridden.has(r.kind)) as CapRule[];
  const s = inputs.throws.find((x) => x.id === sessionId);
  if (!s?.count) return { count: null, hits: [] };
  const week = madridWeekOf(s.date);
  const sameWeek = inputs.throws.filter((x) => x.count && madridWeekOf(x.date) === week).map((x) => ({ id: x.id, date: x.date, order: x.order, count: x.count! }));
  return { count: s.count, hits: [...throwCapHits(sameWeek, ruleCaps, inputs.throwConfigured), ...throwCapHits(sameWeek, protoCaps, true)].filter((h) => h.sessionId === sessionId) };
}
