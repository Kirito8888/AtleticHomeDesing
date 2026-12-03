import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { updatePrefs } from "@/lib/rules/prefs-service";

import { energyProfile } from "./energy-service";
import { checkWeightGoal, type WeightGoalCheck, MAX_WEEKLY_RATE_PCT, MIN_TARGET_BMI } from "./weight-goal";

export const weightGoalSchema = z.object({ targetKg: z.number().min(25).max(300), weeklyRateKg: z.number().min(0).max(3) });

/** Datos de partida de la dueña: peso (media de 7 pesajes), altura y edad. Solo para ella; nunca a la IA. */
async function context(userId: string) {
  const [profile, p] = await Promise.all([energyProfile(userId), prisma.athleteProfile.findUnique({ where: { userId }, select: { heightCm: true } })]);
  return { currentKg: profile.weightKg, heightCm: p?.heightCm ?? null, age: profile.age };
}

export async function getWeightGoalView(userId: string) {
  const [ctx, goal] = await Promise.all([context(userId), prisma.weightGoal.findUnique({ where: { userId } })]);
  const current = goal ? checkWeightGoal({ ...ctx, targetKg: goal.targetKg, weeklyRateKg: goal.weeklyRateKg }) : null;
  return {
    ...ctx,
    minor: ctx.age != null && ctx.age < 18,
    unknownAge: ctx.age == null,
    limits: { minBmi: MIN_TARGET_BMI, maxWeeklyPct: MAX_WEEKLY_RATE_PCT },
    goal: goal ? { targetKg: goal.targetKg, weeklyRateKg: goal.weeklyRateKg } : null,
    check: current,
  };
}
export type WeightGoalView = Awaited<ReturnType<typeof getWeightGoalView>>;

/** Previsualiza las barreras sin guardar (misma función que el guardado: el servidor decide). */
export async function previewWeightGoal(userId: string, input: z.infer<typeof weightGoalSchema>): Promise<WeightGoalCheck> {
  return checkWeightGoal({ ...(await context(userId)), ...input });
}

/** Guarda el objetivo si pasa las barreras (422 con la explicación si no) y alinea `energyGoal`. */
export async function setWeightGoal(userId: string, input: z.infer<typeof weightGoalSchema>) {
  const check = await previewWeightGoal(userId, input);
  if (!check.ok) throw new ApiError(check.code === "minor_maintain_only" || check.code === "missing_birthdate" ? 403 : 422, check.message, { code: check.code });
  await prisma.weightGoal.upsert({ where: { userId }, create: { userId, ...input }, update: input });
  await updatePrefs(userId, { energyGoal: check.direction });
  return { check };
}

export async function deleteWeightGoal(userId: string) {
  await prisma.weightGoal.deleteMany({ where: { userId } });
}
