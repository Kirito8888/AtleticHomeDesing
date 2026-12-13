import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { womenMode } from "@/lib/health/women-service";
import { prisma } from "@/lib/prisma";
import { skinfoldSum } from "@/lib/recovery/body-measures";
import { listMeasures } from "@/lib/recovery/body-measures-service";
import { activeRuleOf } from "@/lib/rules/athlete-rules-service";
import { readPrefs } from "@/lib/rules/prefs";
import { getPrefs } from "@/lib/rules/prefs-service";

import { energyProfile } from "./energy-service";
import { expenditureFor } from "./expenditure-service";
import { type AdjustDraft, type MeasureAdjustParams, type MeasurePoint, measureAdjustDraft } from "./measure-adjust";

/**
 * v3.8 AT7b · borrador de kcal por medidas (solo la dueña; nunca a la IA, la entrenadora, el informe ni el `.ics`).
 * Nada cambia hasta `acceptMeasureAdjust`, que vuelve a calcularlo en el servidor (no se fía del cliente).
 */

/** Medias semanales del peso (fecha = lunes de la semana): suaviza el pesaje de un día. */
function weeklyWeight(rows: Array<{ date: Date; bodyWeightKg: number | null }>): MeasurePoint[] {
  const by = new Map<string, number[]>();
  for (const r of rows) {
    if (r.bodyWeightKg == null) continue;
    const iso = toIsoDay(r.date);
    const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
    const monday = toIsoDay(addDays(dateOnly(iso), -dow));
    by.set(monday, [...(by.get(monday) ?? []), r.bodyWeightKg]);
  }
  return [...by.entries()].map(([date, v]) => ({ date, value: v.reduce((a, b) => a + b, 0) / v.length }));
}

async function gather(userId: string, lastAcceptedAt?: string | null) {
  const rule = await activeRuleOf(userId, "measure-adjust");
  if (!rule) return null;
  const todayIso = toIsoDay(today());
  const since = addDays(today(), -(rule.params.weeks * 7 + 28));
  const [measures, weights, ex, profile, athlete, goal, women, prefs] = await Promise.all([
    listMeasures(userId),
    prisma.recoveryMetrics.findMany({ where: { userId, date: { gte: since }, bodyWeightKg: { not: null } }, select: { date: true, bodyWeightKg: true } }),
    expenditureFor(userId),
    energyProfile(userId),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { heightCm: true } }),
    prisma.weightGoal.findUnique({ where: { userId } }),
    womenMode(userId),
    getPrefs(userId),
  ]);
  const points = {
    waist: measures.flatMap((m) => (m.girths.cintura != null ? [{ date: m.date, value: m.girths.cintura }] : [])),
    skinfolds: measures.flatMap((m) => {
      const s = skinfoldSum(m.skinfolds);
      return s != null ? [{ date: m.date, value: s }] : [];
    }),
    weight: weeklyWeight(weights),
  };
  const draft = measureAdjustDraft({
    params: rule.params as MeasureAdjustParams,
    today: todayIso,
    points,
    age: profile.age,
    maintenanceKcal: ex.estimate.status === "ok" ? ex.estimate.kcal : null,
    trendWeightKg: ex.estimate.status === "ok" ? ex.estimate.trendWeightKg : null,
    current: ex.current ? { kcal: ex.current.kcal, proteinG: ex.current.proteinG, carbsG: ex.current.carbsG, fatG: ex.current.fatG } : null,
    modelEnabled: prefs.energyModel.enabled,
    paused: women !== "NONE",
    lastAcceptedAt: lastAcceptedAt !== undefined ? lastAcceptedAt : prefs.measureAdjustAcceptedAt,
    weightKg: profile.weightKg,
    heightCm: athlete?.heightCm ?? null,
    weightGoal: goal ? { targetKg: goal.targetKg, weeklyRateKg: goal.weeklyRateKg } : null,
  });
  return { rule, draft, current: ex.current, today: todayIso };
}

export type MeasureAdjustView = { rule: { key: string; params: MeasureAdjustParams; message: string | null } | null; draft: AdjustDraft | null; current: { kcal: number; effectiveFrom: string } | null };

export async function measureAdjustView(userId: string): Promise<MeasureAdjustView> {
  const g = await gather(userId);
  if (!g) return { rule: null, draft: null, current: null };
  return { rule: { key: g.rule.key, params: g.rule.params as MeasureAdjustParams, message: g.rule.message }, draft: g.draft, current: g.current ? { kcal: g.current.kcal, effectiveFrom: g.current.effectiveFrom } : null };
}

/** «Aceptar»: recalcula bajo candado por usuaria, guarda el objetivo desde hoy y anota el día (uno cada 7 días). */
export async function acceptMeasureAdjust(userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"measure-adjust:" + userId}))`;
    const row = await tx.athleteProfile.findUnique({ where: { userId }, select: { prefs: true } });
    const fresh = readPrefs(row?.prefs);
    const g = await gather(userId, fresh.measureAdjustAcceptedAt);
    if (!g) throw new ApiError(409, "No tienes activa la regla «ajuste por medidas»", { code: "no_rule" });
    if (g.draft.status !== "draft") throw new ApiError(g.draft.code === "maintain_only" ? 403 : 409, g.draft.reason, { code: g.draft.code });
    const goal = g.draft.goal;
    const date = dateOnly(g.today);
    const fiberAndFactor = g.current ? { fiberG: g.current.fiberG, trainingDayKcalFactor: g.current.trainingDayKcalFactor } : {};
    await tx.nutritionGoal.upsert({
      where: { userId_effectiveFrom: { userId, effectiveFrom: date } },
      create: { userId, effectiveFrom: date, kcal: goal.kcal, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG, ...fiberAndFactor },
      update: { kcal: goal.kcal, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG },
    });
    const prefs = { ...fresh, measureAdjustAcceptedAt: g.today } satisfies Record<string, unknown>;
    await tx.athleteProfile.upsert({ where: { userId }, create: { userId, prefs: prefs as Prisma.InputJsonValue }, update: { prefs: prefs as Prisma.InputJsonValue } });
    return { accepted: true as const, goal, deltaKcal: g.draft.deltaKcal };
  });
}
