import "server-only";

import { dateOnly, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

/**
 * NC10 · Pasos diarios: lo ÚNICO de las series de Apple Salud que puede llegar a la IA (informe semanal). Lee solo `steps`:
 * nunca FC, temperatura, glucosa, SpO2, respiración ni energía (`FORBIDDEN` en `architecture.ts` prohíbe el resto de `lib/health/series*`).
 */
export async function weeklySteps(userId: string, from: Date, to: Date): Promise<{ avgPerDay: number; days: number } | null> {
  const rows = await prisma.healthDaily.findMany({
    where: { userId, date: { gte: dateOnly(toIsoDay(from)), lte: dateOnly(toIsoDay(to)) }, steps: { not: null } },
    select: { steps: true },
  });
  if (!rows.length) return null; // sin dato = null, nunca 0
  return { avgPerDay: Math.round(rows.reduce((a, r) => a + (r.steps ?? 0), 0) / rows.length), days: rows.length };
}
