import "server-only";

import { dateOnly, toIsoDay } from "@/lib/dates";
import { type AppleEnergyCompare, compareAppleEnergy } from "@/lib/health/apple-energy";
import { seriesRange } from "@/lib/health/series-service";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";

import { factorForDay } from "./energy-service";

/**
 * NC10 · Contraste con la energía diaria de Apple Salud (activa + basal), solo para la dueña (`lib/ai/**` no importa `nutrition/energy*`).
 * Se muestra AL LADO del factor de actividad del modelo; nunca lo cambia ni lo sustituye.
 * Sin doble conteo: las kcal de las sesiones hechas con kcal ya van dentro de la activa de Apple, así que se restan.
 */
export async function appleEnergyForDays(userId: string, days: string[]): Promise<AppleEnergyCompare[]> {
  if (!days.length) return [];
  const sorted = [...days].sort();
  const from = sorted[0];
  const to = sorted[sorted.length - 1];
  const [series, sessions, prefs] = await Promise.all([
    seriesRange(userId, from, to),
    prisma.trainingSession.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) }, status: "COMPLETED" }, select: { date: true, kcal: true } }),
    getPrefs(userId),
  ]);
  const factorFor = factorForDay(prefs.energyModel);
  const bySession = new Map<string, { kcal: number; without: number }>();
  for (const s of sessions) {
    const k = toIsoDay(s.date);
    const cur = bySession.get(k) ?? { kcal: 0, without: 0 };
    if (s.kcal != null && s.kcal > 0) cur.kcal += s.kcal;
    else cur.without++;
    bySession.set(k, cur);
  }
  return days.map((day) => {
    const s = series.get(day);
    const ss = bySession.get(day);
    return compareAppleEnergy({ day, activeKcal: s?.activeKcal ?? null, basalKcal: s?.basalKcal ?? null, sessionKcal: ss?.kcal ?? 0, sessionsWithoutKcal: ss?.without ?? 0 }, factorFor(day));
  });
}
