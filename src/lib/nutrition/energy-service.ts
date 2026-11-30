import "server-only";

import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { listBodyComposition } from "@/lib/health/isak-service";
import { prisma } from "@/lib/prisma";
import { getPrefs, updatePrefs } from "@/lib/rules/prefs-service";
import { ageAt } from "@/lib/training/reference-curves";

import { bmr, calibrationDraft, type CalibrationDraft, dayEnergy, type DayEnergy, dayMacros, type DayMacros, type SessionEnergy, type SessionEnergyInput, sessionNetKcal, type SexKey, weekSummary, type WeekDay } from "./energy";
import { type DayPlan, type FloorsG, planFor, type PlanResult, resolveDayPlan } from "./energy-plan";
import { expenditureFor } from "./expenditure-service";
import { type SessionKind, sessionKind, weekdayOf } from "./macro-rules";

/**
 * Bloque NE · energía y macros de **la propia usuaria**. Sin `athleteId`: el peso, el basal y, con
 * Cunningham, la masa magra del ISAK (salud cifrada) no salen hacia la entrenadora, la IA, el informe
 * semanal ni el .ics (`lib/ai/**` no importa `lib/nutrition/energy*`).
 */
const ISAK_MAX_AGE_DAYS = 90;

export async function energyProfile(userId: string) {
  const [profile, weights, isak] = await Promise.all([
    prisma.athleteProfile.findUnique({ where: { userId }, select: { birthDate: true, sex: true, heightCm: true, bodyWeightKg: true } }),
    prisma.recoveryMetrics.findMany({ where: { userId, bodyWeightKg: { not: null } }, orderBy: { date: "desc" }, take: 7, select: { bodyWeightKg: true } }),
    listBodyComposition(userId),
  ]);
  const todayIso = toIsoDay(today());
  // Años cumplidos (la fórmula de Mifflin se define con la edad en años enteros)
  const age = profile?.birthDate ? Math.floor(ageAt(toIsoDay(profile.birthDate), todayIso)) : null;
  const recent = weights.map((w) => w.bodyWeightKg!).filter((x) => x > 0);
  const weightKg = recent.length ? Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10 : (profile?.bodyWeightKg ?? null);
  const last = isak.at(-1);
  const fresh = last && (dateOnly(todayIso).getTime() - dateOnly(last.date).getTime()) / 86_400_000 <= ISAK_MAX_AGE_DAYS;
  const leanMassKg = fresh && last ? Math.round((last.input.weightKg - last.result.masses.fat.kg) * 10) / 10 : null;
  const sex = (profile?.sex ?? null) as SexKey | null;
  const basal = bmr({ sex, heightCm: profile?.heightCm ?? null, weightKg, age, leanMassKg });
  return { basal, weightKg, age, sex, usedIsak: basal.method === "cunningham" };
}
type Profile = Awaited<ReturnType<typeof energyProfile>>;

async function sessionsBetween(userId: string, from: string, to: string, profile: Profile) {
  const rows = await prisma.trainingSession.findMany({
    where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) }, status: { in: ["COMPLETED", "PLANNED"] } },
    select: {
      id: true, date: true, title: true, status: true, type: true, durationSec: true, sessionRpe: true, kcal: true, source: true,
      technical: { select: { id: true } },
      strength: { select: { id: true } },
      track: { select: { modality: true, distanceM: true, hrAvg: true, _count: { select: { intervals: true } } } },
    },
  });
  const byDay = new Map<string, { energy: SessionEnergy[]; facts: Parameters<typeof sessionKind>[0] }>();
  for (const r of rows) {
    const day = toIsoDay(r.date);
    const input: SessionEnergyInput = {
      id: r.id, title: r.title ?? "Sesión", status: r.status as "PLANNED" | "COMPLETED", type: r.type, modality: r.track?.modality ?? null,
      durationSec: r.durationSec, sessionRpe: r.sessionRpe, distanceM: r.track?.distanceM ?? null, hrAvg: r.track?.hrAvg ?? null,
      kcal: r.kcal, kcalFrom: r.source === "APPLE_FITNESS" ? "device" : "manual",
    };
    const e = sessionNetKcal(input, { weightKg: profile.weightKg, age: profile.age, sex: profile.sex, bmrKcal: profile.basal.kcal });
    const cur = byDay.get(day) ?? { energy: [], facts: [] };
    cur.energy.push(e);
    cur.facts.push({
      type: r.type, hasStrength: Boolean(r.strength), hasTechnical: r.technical != null, durationSec: r.durationSec, sessionRpe: r.sessionRpe,
      track: r.track ? { modality: r.track.modality, distanceM: r.track.distanceM, intervals: r.track._count.intervals } : null,
    });
    byDay.set(day, cur);
  }
  return byDay;
}

export type EnergyDay = {
  day: string;
  kind: SessionKind;
  energy: DayEnergy;
  sessions: SessionEnergy[];
  macros: DayMacros | null;
  warnings: string[];
  /** NE2: plan que manda ese día (el suyo o el de su día de la semana) y, si no se pudo resolver, por qué. */
  plan: DayPlan | null;
  planReason: string | null;
  floorsG: FloorsG | null;
};

const toDayMacros = (r: Extract<PlanResult, { ok: true }>): DayMacros => ({ kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, warnings: r.warnings });

/** Gasto, objetivo y macros de varios días con una sola lectura de perfil y de sesiones. `null` si falta el basal. */
export async function energyForDays(userId: string, days: string[]): Promise<{ profile: Profile; days: EnergyDay[] } | null> {
  const [profile, prefs] = await Promise.all([energyProfile(userId), getPrefs(userId)]);
  if (profile.basal.kcal == null) return null;
  const sorted = [...days].sort();
  const from = sorted[0];
  const to = sorted[sorted.length - 1];
  const [byDay, comps] = await Promise.all([
    sessionsBetween(userId, from, to, profile),
    prisma.calendarEvent.findMany({ where: { userId, type: "COMPETITION", startAt: { gte: dateOnly(from), lt: addDays(dateOnly(to), 1) } }, select: { startAt: true } }),
  ]);
  const compDays = new Set(comps.map((c) => toIsoDay(c.startAt)));
  const out: EnergyDay[] = days.map((day) => {
    const d = byDay.get(day);
    const sessions = d?.energy ?? [];
    const kind = sessionKind(d?.facts ?? [], compDays.has(day), prefs);
    const energy = dayEnergy({ bmr: profile.basal.kcal!, neatFactor: prefs.energyModel.neatFactor, calibration: prefs.energyModel.calibration, sessions, goal: prefs.energyGoal, age: profile.age });
    const plan = planFor(prefs, day, weekdayOf(day));
    let macros: DayMacros | null = null;
    let planReason: string | null = null;
    let floorsG: FloorsG | null = null;
    if (plan) {
      const r = resolveDayPlan({ plan, autoKcal: energy.targetKcal, weightKg: profile.weightKg, kind, floors: prefs.macroFloors, flex: prefs.macroPlan.flex });
      if (r.ok) {
        macros = toDayMacros(r);
        floorsG = r.floorsG;
      } else planReason = r.reason;
    } else if (prefs.macroMode === "percent" || prefs.macroMode === "gkg") {
      macros = dayMacros({ mode: prefs.macroMode, kcal: energy.targetKcal, weightKg: profile.weightKg, kind, pct: prefs.macroPct, gkg: prefs.macroGkg });
    }
    return { day, kind, energy, sessions, macros, plan, planReason, floorsG, warnings: [...sessions.flatMap((s) => (s.warning ? [s.warning] : [])), ...(macros?.warnings ?? []), ...(planReason ? [planReason] : [])] };
  });
  return { profile, days: out };
}

/** Objetivo de un día para `getDay` cuando el modelo está activo (`null` = falta el basal: se usan las reglas de siempre). */
export async function energyTargetForDay(userId: string, day: string) {
  const r = await energyForDays(userId, [day]);
  if (!r) return null;
  return { day: r.days[0], weightKg: r.profile.weightKg, method: r.profile.basal.method };
}

/** NE2 sin el modelo de energía: las kcal «auto» son las del objetivo general (reglas o base); el peso, el del perfil. */
export async function planOnlyForDay(userId: string, plan: DayPlan, kind: SessionKind, autoKcal: number | null) {
  const [profile, prefs] = await Promise.all([energyProfile(userId), getPrefs(userId)]);
  const result = resolveDayPlan({ plan, autoKcal, weightKg: profile.weightKg, kind, floors: prefs.macroFloors, flex: prefs.macroPlan.flex });
  return { result, weightKg: profile.weightKg };
}

const mondayOf = (iso: string) => toIsoDay(addDays(dateOnly(iso), -(weekdayOf(iso) - 1)));

export type EnergyOverview = {
  enabled: boolean;
  basal: Profile["basal"];
  weightKg: number | null;
  usedIsak: boolean;
  week: { from: string; days: EnergyDay[]; summary: ReturnType<typeof weekSummary> } | null;
  calibration: CalibrationDraft;
  current: { neatFactor: number; calibration: number };
};

/** Vista para `/nutrition/gasto`: basal, semana (lunes–domingo) con macros y borrador de calibración. */
export async function energyOverview(userId: string, ref = toIsoDay(today())): Promise<EnergyOverview> {
  const prefs = await getPrefs(userId);
  const from = mondayOf(ref);
  const days = Array.from({ length: 7 }, (_, i) => toIsoDay(addDays(dateOnly(from), i)));
  const r = await energyForDays(userId, days);
  const profile = r?.profile ?? (await energyProfile(userId));
  const current = { neatFactor: prefs.energyModel.neatFactor, calibration: prefs.energyModel.calibration };
  let week: EnergyOverview["week"] = null;
  if (r) {
    const wd: WeekDay[] = r.days.map((d) => ({ day: d.day, kcal: d.macros?.kcal ?? d.energy.targetKcal, proteinG: d.macros?.proteinG ?? 0, carbsG: d.macros?.carbsG ?? 0, fatG: d.macros?.fatG ?? 0 }));
    week = { from, days: r.days, summary: weekSummary(wd) };
  }
  return { enabled: prefs.energyModel.enabled, basal: profile.basal, weightKg: profile.weightKg, usedIsak: profile.usedIsak, week, calibration: await calibrationFor(userId, profile, prefs), current };
}

async function calibrationFor(userId: string, profile: Profile, prefs: Awaited<ReturnType<typeof getPrefs>>): Promise<CalibrationDraft> {
  if (profile.basal.kcal == null) return { status: "none", reason: "Completa tu perfil (peso, talla, fecha de nacimiento y sexo) para calcular el basal." };
  const ex = await expenditureFor(userId);
  if (ex.estimate.status !== "ok") return { status: "none", reason: "Aún calibrando: hacen falta 3 semanas de peso y comida para ajustar el cálculo." };
  const byDay = await sessionsBetween(userId, ex.window.from, ex.window.to, profile);
  const n = 28;
  let sessionsTotal = 0;
  for (const d of byDay.values()) sessionsTotal += d.energy.filter((s) => !s.planned).reduce((a, s) => a + s.kcal, 0);
  return calibrationDraft({ observedKcal: ex.estimate.kcal, avgBaseAt1: profile.basal.kcal * prefs.energyModel.neatFactor, avgSessionsKcal: sessionsTotal / n, current: prefs.energyModel.calibration });
}

/** «Aceptar»: recalcula el borrador en el servidor (no se fía del cliente) y guarda el factor. */
export async function acceptCalibration(userId: string) {
  const [profile, prefs] = await Promise.all([energyProfile(userId), getPrefs(userId)]);
  const draft = await calibrationFor(userId, profile, prefs);
  if (draft.status !== "draft") return { accepted: false as const, reason: draft.reason };
  await updatePrefs(userId, { energyModel: { ...prefs.energyModel, calibration: draft.to, calibrationAcceptedAt: new Date().toISOString() } });
  return { accepted: true as const, calibration: draft.to };
}
