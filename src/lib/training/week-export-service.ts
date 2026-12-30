import "server-only";

import { dayView } from "@/lib/ai-plan/day-view";
import { ApiError } from "@/lib/api";
import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { isActiveVariant } from "@/lib/planning/plan-import/rules";
import type { ParsedWeek, PlanBlock, SessionKind } from "@/lib/planning/plan-import/types";
import { prisma } from "@/lib/prisma";
import { BODY_AREA_LABEL } from "@/lib/recovery/injury-rules";
import { GIRTHS, SKINFOLDS } from "@/lib/recovery/body-measures";
import { listMeasures } from "@/lib/recovery/body-measures-service";
import { LEGACY_ZONES, zoneLabel } from "@/lib/recovery/morning";
import { legacyChecks, listMorning, listSymptoms, listZones } from "@/lib/recovery/morning-service";
import { MOMENT_LABEL, type Moment } from "@/lib/recovery/session-pain";
import { painForSessions } from "@/lib/recovery/session-pain-service";
import { rulesToday } from "@/lib/rules/alerts-service";
import { activeRulesMany } from "@/lib/rules/athlete-rules-service";
import { readPrefs } from "@/lib/rules/prefs";
import { loadRuleInputs, throwWeeks } from "@/lib/rules/rules-service";
import { notFromStrava, PRIVATE_SOURCES } from "@/lib/strava/policy";

import { planToBlocks } from "./plan-to-form";
import { planVsDone } from "./plan-vs-done";
import { rmContext } from "./rm-service";
import { feelingSchema } from "./schemas";
import { type CapRule, countThrows, emptyByKind, madridWeekOf, readThrowConfig, THROW_KINDS, throwCapHits } from "./throw-count";
import type { StoredMeso, WeekData, WeekHealth, WeekSession } from "./week-export";

/**
 * v3.9 AT10 · Lee la semana de la dueña para exportarla (`week-export.ts` le da forma). Todo por `userId`: nunca lee
 * a otra persona. Lo importado de Strava o Apple (`PRIVATE_SOURCES`) no sale. Dolor, zonas, sensaciones y medidas
 * solo con `sensitive` (y los avisos de dolor y recuperación, y el tope de la vuelta tras lesión, también).
 */

const THROW_EVENTS = new Set(["JAVELIN", "SHOT_PUT", "DISCUS", "HAMMER", "WEIGHT_THROW", "OTHER"]);

/** «AAAA-MM-DD» de cualquier día → lunes y domingo de su semana (día de Madrid). Sin día, la semana de hoy. */
export function weekRange(week: string | null): { monday: string; sunday: string } {
  const day = week ?? toIsoDay(today());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || toIsoDay(dateOnly(day)) !== day) throw new ApiError(400, "Semana no válida: usa week=AAAA-MM-DD");
  const monday = madridWeekOf(day);
  return { monday, sunday: toIsoDay(addDays(dateOnly(monday), 6)) };
}

export async function weekExportData(userId: string, opts: { week: string | null; sensitive: boolean; meso?: string | null; notice: string; now?: Date }): Promise<WeekData> {
  const { monday, sunday } = weekRange(opts.week);
  const from = dateOnly(monday);
  const to = dateOnly(sunday);
  const todayIso = toIsoDay(today());

  const [planDays, sessions, privateSkipped, profile, rm] = await Promise.all([
    prisma.planDay.findMany({ where: { userId, date: { gte: from, lte: to } }, orderBy: [{ date: "asc" }, { key: "asc" }], include: { meso: true } }),
    prisma.trainingSession.findMany({
      where: { userId, date: { gte: from, lte: to }, ...notFromStrava },
      orderBy: [{ date: "asc" }, { startedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        date: true,
        title: true,
        type: true,
        status: true,
        durationSec: true,
        sessionRpe: true,
        feelings: true,
        technical: { select: { event: true, isCompetition: true, implementWeightG: true, quickCounts: true, attempts: { select: { kind: true, implementWeightG: true } } } },
        strength: { select: { sets: { orderBy: { order: "asc" }, select: { setType: true, reps: true, weightKg: true, isWarmup: true, rir: true, rpe: true, exerciseId: true, exercise: { select: { name: true } } } } } },
      },
    }),
    prisma.trainingSession.count({ where: { userId, date: { gte: from, lte: to }, source: { in: PRIVATE_SOURCES } } }),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { prefs: true } }),
    rmContext(userId),
  ]);

  // Plan: días de la opción activa de cada bloque
  const mesoById = new Map<string, StoredMeso>();
  for (const d of planDays) {
    if (!isActiveVariant(d.variant, d.meso.variant)) continue;
    let m = mesoById.get(d.mesoId);
    if (!m) {
      const variants = Array.isArray(d.meso.variants) ? d.meso.variants : [];
      m = {
        code: d.meso.code,
        name: d.meso.name,
        start: toIsoDay(d.meso.startDate),
        end: toIsoDay(d.meso.endDate),
        version: d.meso.version,
        intro: (d.meso.intro ?? []) as StoredMeso["intro"],
        annexes: (d.meso.annexes ?? []) as StoredMeso["annexes"],
        weeks: (d.meso.weeks ?? []) as ParsedWeek[],
        hasVariants: variants.length > 0,
        days: [],
      };
      mesoById.set(d.mesoId, m);
    }
    m.days.push({ key: d.key, variant: d.variant, week: d.week, code: d.code, date: d.date ? toIsoDay(d.date) : null, relDay: d.relDay, title: d.title, durationMin: d.durationMin, competition: d.competition, type: d.type as SessionKind, weekTitle: d.weekTitle, blocks: d.content as PlanBlock[] });
  }
  const mesos = [...mesoById.values()];
  if (opts.meso && !mesos.some((m) => m.code === opts.meso)) throw new ApiError(404, "Ese bloque no tiene días esta semana");
  const jsonMeso = opts.meso ?? [...mesos].sort((a, b) => b.days.length - a.days.length)[0]?.code ?? null;
  const planBySession = new Map(planDays.filter((d) => d.sessionId).map((d) => [d.sessionId!, d]));

  // Lanzamientos
  const config = readThrowConfig(readPrefs(profile?.prefs).throwCount);
  const weekByKind = emptyByKind();
  let weekAll = 0;
  let weekCounted = 0;
  const counts = new Map<string, ReturnType<typeof countThrows>>();
  for (const s of sessions) {
    if (s.status !== "COMPLETED" || !s.technical || !THROW_EVENTS.has(s.technical.event)) continue;
    const c = countThrows(s.technical, config);
    counts.set(s.id, c);
    weekAll += c.all;
    weekCounted += c.total;
    for (const k of THROW_KINDS) weekByKind[k] += c.byKind[k];
  }

  // Topes (AT3) y, solo con datos de salud, los de la vuelta tras lesión (AT2)
  const capDay = sunday;
  const [rules, inputs, weekly] = await Promise.all([activeRulesMany([userId]), loadRuleInputs(userId, capDay, 7), throwWeeks(userId, capDay, 1)]);
  const protoCaps = opts.sensitive ? (inputs.returnProtocol?.caps ?? []) : [];
  const overridden = new Set((inputs.returnProtocol?.caps ?? []).map((r) => r.kind));
  const ruleCaps = (rules.get(userId) ?? []).filter((r) => (r.kind === "throw-cap-session" || r.kind === "throw-cap-week") && !overridden.has(r.kind)) as CapRule[];
  const sameWeek = inputs.throws.filter((x) => x.count && madridWeekOf(x.date) === monday).map((x) => ({ id: x.id, date: x.date, order: x.order, count: x.count! }));
  const hits = [...throwCapHits(sameWeek, ruleCaps, inputs.throwConfigured), ...throwCapHits(sameWeek, protoCaps, true)];
  const protoWeekCap = inputs.returnProtocol?.caps?.some((r) => r.kind === "throw-cap-week");
  const cap = protoWeekCap && !opts.sensitive ? null : weekly.cap;

  // Sesiones
  const out: WeekSession[] = sessions.map((s) => {
    const pd = planBySession.get(s.id);
    const done = (s.strength?.sets ?? []).map((x) => ({ exerciseId: x.exerciseId, exercise: x.exercise.name, reps: x.reps, weightKg: x.weightKg ?? 0, isWarmup: x.isWarmup, setType: x.setType, rir: x.rir, rpe: x.rpe }));
    const planned = pd && s.status === "COMPLETED" ? planToBlocks(dayView(pd).blocks, rm).blocks : [];
    const strength = s.status === "COMPLETED" && (planned.length || done.length) ? planVsDone(planned, done).map((r) => ({ exercise: r.exercise, plan: r.plan, done: r.done })) : [];
    const c = counts.get(s.id);
    const durationMin = s.durationSec != null ? Math.round(s.durationSec / 60) : null;
    return {
      date: toIsoDay(s.date),
      title: s.title || pd?.title || "Sesión",
      type: s.type,
      status: s.status,
      durationMin,
      srpe: s.sessionRpe,
      load: s.sessionRpe != null && durationMin != null && s.status === "COMPLETED" ? Math.round(s.sessionRpe * durationMin) : null,
      plan: pd ? { meso: pd.meso.code, code: pd.code } : null,
      strength,
      throws: c ? { counted: c.total, all: c.all, byKind: c.byKind } : null,
      alerts: hits
        .filter((h) => h.sessionId === s.id)
        .map((h) => `${h.kind === "throw-cap-session" ? "Tope por sesión" : "Tope semanal"}: ${h.value} de ${h.max}${h.message ? ` · ${h.message}` : ""}`),
    };
  });

  // Avisos de «Mis reglas» al final de la semana (o hoy, si sigue en curso)
  const alertsDay = monday > todayIso ? null : sunday < todayIso ? sunday : todayIso;
  const alerts = alertsDay ? (await rulesToday(userId, alertsDay)).filter((a) => opts.sensitive || a.scope === "load").map((a) => ({ title: a.title, message: a.message, scope: a.scope })) : [];

  return {
    monday,
    sunday,
    exportedAt: (opts.now ?? new Date()).toISOString(),
    notice: opts.notice,
    mesos,
    jsonMeso,
    sessions: out,
    privateSkipped,
    week: { counted: weekCounted, all: weekAll, byKind: weekByKind, configured: config != null, cap },
    alerts,
    alertsDay,
    health: opts.sensitive ? await weekHealth(userId, monday, sunday, sessions) : null,
  };
}

/** Salud de la semana (solo con `sensitive`): dolor por sesión, sensaciones, control de la mañana y medidas. */
async function weekHealth(userId: string, monday: string, sunday: string, sessions: Array<{ id: string; date: Date; title: string | null; feelings: unknown }>): Promise<WeekHealth> {
  const [zones, symptoms, pain, morning, legacy, measures] = await Promise.all([
    listZones(userId),
    listSymptoms(userId),
    painForSessions(userId, sessions.map((s) => s.id)),
    listMorning(userId, monday, sunday),
    legacyChecks(userId, monday, sunday),
    listMeasures(userId),
  ]);
  const zoneName = new Map(zones.map((z) => [z.id, zoneLabel(z)]));
  const symptomName = new Map(symptoms.map((s) => [s.id, s.name]));
  const named = <T>(o: Record<string, T>, names: Map<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [names.get(k) ?? "Zona borrada", v]));
  const title = (s: { title: string | null }) => s.title || "Sesión";

  const painLog: WeekHealth["painLog"] = [];
  const feelings: WeekHealth["feelings"] = [];
  for (const s of sessions) {
    const v = pain.get(s.id);
    for (const m of ["DURING", "HOUR", "NEXT_DAY"] as Moment[]) if (v?.[m] && Object.keys(v[m]!).length) painLog.push({ date: toIsoDay(s.date), session: title(s), moment: MOMENT_LABEL[m], zones: named(v[m]!, zoneName) });
    const f = feelingSchema.array().safeParse(s.feelings);
    if (f.success && f.data.length) feelings.push({ date: toIsoDay(s.date), session: title(s), zones: Object.fromEntries(f.data.map((x) => [`${BODY_AREA_LABEL[x.area]}${x.side ? ` (${x.side === "LEFT" ? "izq." : x.side === "RIGHT" ? "dcha." : "ambos"})` : ""}`, x.pain])) });
  }

  const byDay = new Map<string, { date: string; zones: Record<string, number>; symptoms: Record<string, boolean> }>();
  for (const m of morning) byDay.set(m.date, { date: m.date, zones: named(m.zones, zoneName), symptoms: named(m.symptoms, symptomName) });
  for (const l of legacy) {
    const cur = byDay.get(l.date) ?? { date: l.date, zones: {}, symptoms: {} };
    for (const z of LEGACY_ZONES) {
      const v = l[z.field];
      if (v == null) continue;
      if (z.kind === "pain") cur.zones[`${z.name} (antiguo)`] = v as number;
      else cur.symptoms[`${z.name} (antiguo)`] = v as boolean;
    }
    byDay.set(l.date, cur);
  }

  const label = <K extends string>(o: Partial<Record<K, number>>, names: Record<K, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => [names[k as K] ?? k, v as number]));
  return {
    painLog,
    feelings,
    morning: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    measures: measures
      .filter((m) => m.date >= monday && m.date <= sunday)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((m) => ({ date: m.date, girths: label(m.girths, GIRTHS), skinfolds: label(m.skinfolds, SKINFOLDS) })),
  };
}
