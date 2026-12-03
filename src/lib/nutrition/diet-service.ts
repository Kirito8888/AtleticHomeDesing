import "server-only";

import { ApiError } from "@/lib/api";
import { localDay, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { getPrefs, updatePrefs } from "@/lib/rules/prefs-service";

import { DIET_MINOR_TEXT, DIET_NO_BIRTH_TEXT, DIET_TEMPLATES, type DietId, dietTemplate, templateDraft, templatePlan } from "./diet-templates";
import { energyProfile } from "./energy-service";
import { fastingEligibility } from "./fasting";

/** Sin fecha de nacimiento o menor de 18: solo las plantillas con `minorAllowed`. Decide el servidor, no la interfaz. */
async function access(userId: string) {
  const p = await prisma.athleteProfile.findUnique({ where: { userId }, select: { birthDate: true } });
  return fastingEligibility(p?.birthDate ? toIsoDay(p.birthDate) : null, localDay(new Date()));
}

export async function dietOverview(userId: string) {
  const [acc, prefs, profile, goal] = await Promise.all([
    access(userId),
    getPrefs(userId),
    energyProfile(userId),
    prisma.nutritionGoal.findFirst({ where: { userId, effectiveFrom: { lte: today() } }, orderBy: { effectiveFrom: "desc" }, select: { kcal: true } }),
  ]);
  const autoKcal = goal?.kcal ?? null;
  const templates = DIET_TEMPLATES.map((t) => ({
    id: t.id, name: t.name, summary: t.summary, note: t.note,
    available: acc === "ADULT" || t.minorAllowed,
    unavailableReason: acc === "ADULT" || t.minorAllowed ? null : acc === "MINOR" ? DIET_MINOR_TEXT : DIET_NO_BIRTH_TEXT,
    preview: templateDraft({ id: t.id, autoKcal, weightKg: profile.weightKg, floors: prefs.macroFloors }),
  }));
  return { templates, autoKcal, weightKg: profile.weightKg, replacesPlan: prefs.macroMode === "plan" };
}
export type DietOverview = Awaited<ReturnType<typeof dietOverview>>;

/** «Aceptar»: el borrador pasa a `macroPlan` y el modo «plan» (los objetivos por fecha siguen mandando). */
export async function applyDietTemplate(userId: string, id: DietId) {
  const t = dietTemplate(id);
  if (!t.minorAllowed) {
    const acc = await access(userId);
    if (acc === "MINOR") throw new ApiError(403, DIET_MINOR_TEXT);
    if (acc === "UNKNOWN") throw new ApiError(403, DIET_NO_BIRTH_TEXT);
  }
  await updatePrefs(userId, { macroPlan: templatePlan(id), macroMode: "plan" });
  return { applied: id };
}
