import "server-only";

import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { fatFreeMass } from "@/lib/health/ffm-service";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";

import { availabilityWeek, type EaInput, eaTarget } from "./availability";
import { energyProfile, sessionEnergyByDay } from "./energy-service";

/**
 * NE3 · disponibilidad energética de la dueña (sin `athleteId`): 7 días hasta `ref`.
 * Ejercicio = kcal netas de las sesiones HECHAS con el mismo cálculo de NE pero **sin restar el factor de actividad**
 * (`factorFor = 1`): la EA se mide sobre el gasto del ejercicio por encima del reposo.
 */
export async function availabilityFor(userId: string, ref = toIsoDay(today())) {
  const from = toIsoDay(addDays(dateOnly(ref), -6));
  const [profile, prefs] = await Promise.all([energyProfile(userId), getPrefs(userId)]);
  const [macros, byDay, ffm] = await Promise.all([
    prisma.macros.groupBy({ by: ["date"], where: { userId, date: { gte: dateOnly(from), lte: dateOnly(ref) } }, _sum: { kcal: true } }),
    sessionEnergyByDay(userId, from, ref, profile, () => 1),
    fatFreeMass(userId, ref, profile.weightKg),
  ]);
  const intake = new Map(macros.map((m) => [toIsoDay(m.date), m._sum.kcal ?? 0]));
  const days: EaInput[] = Array.from({ length: 7 }, (_, i) => {
    const d = toIsoDay(addDays(dateOnly(from), i));
    const done = (byDay.get(d)?.energy ?? []).filter((s) => !s.planned);
    return { date: d, intakeKcal: intake.get(d) ?? null, exerciseKcal: done.reduce((a, s) => a + s.kcal, 0) };
  });
  const target = eaTarget(profile.sex, prefs.availability);
  const warnings = [...new Set([...byDay.values()].flatMap((v) => v.energy.filter((s) => !s.planned && s.warning).map((s) => s.warning!)))];
  return { from, to: ref, sex: profile.sex, result: availabilityWeek(days, ffm, { target, low: prefs.availability.low }), thresholds: prefs.availability, warnings };
}
