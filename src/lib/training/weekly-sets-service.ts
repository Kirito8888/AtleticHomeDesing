import "server-only";

import { addDays, startOfIsoWeek, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { figureBody } from "@/lib/figure/body-service";
import { getPrefs } from "@/lib/rules/prefs-service";

import { LOAD_DAYS, type LoadTallies } from "./muscle-load";
import { emptyTally, type SetTally, tallySets } from "./weekly-sets";

/** Semanas hacia atrás que se llevan al formulario: cambiar la fecha a una de ellas recalcula sin red. */
const WEEKS_BACK = 3;

/**
 * Series efectivas hechas por semana (lunes) y grupo muscular: la actual, las anteriores y, al editar, la de la sesión.
 * Una semana que viene en el resultado está leída entera (vacía = 0 series); una que no viene no se ha leído.
 * `excludeSessionId`: la que se edita, porque sus series las cuenta el formulario.
 */
export async function weeklySetTallies(userId: string, opts: { excludeSessionId?: string; date?: Date } = {}): Promise<Record<string, SetTally>> {
  const thisWeek = startOfIsoWeek(today());
  const weeks = new Map<string, Date>();
  for (let i = WEEKS_BACK; i >= 0; i--) weeks.set(toIsoDay(addDays(thisWeek, -7 * i)), addDays(thisWeek, -7 * i));
  if (opts.date) {
    const w = startOfIsoWeek(opts.date);
    weeks.set(toIsoDay(w), w);
  }
  const out: Record<string, SetTally> = {};
  for (const w of weeks.keys()) out[w] = emptyTally();
  const sets = await prisma.strengthSet.findMany({
    where: {
      isWarmup: false,
      strengthSession: {
        session: { userId, status: "COMPLETED", ...(opts.excludeSessionId ? { id: { not: opts.excludeSessionId } } : {}), OR: [...weeks.values()].map((w) => ({ date: { gte: w, lt: addDays(w, 7) } })) },
      },
    },
    select: { reps: true, isWarmup: true, setType: true, exercise: { select: { name: true, primaryMuscle: true, secondaryMuscles: true } }, strengthSession: { select: { session: { select: { date: true } } } } },
  });
  for (const s of sets) tallySets([s], out[toIsoDay(startOfIsoWeek(s.strengthSession.session.date))]);
  return out;
}

/** v3.29 · Series efectivas de los últimos 7 y 28 días (hoy incluido), para el mapa de carga. Una sola lectura. */
export async function muscleLoadTallies(userId: string): Promise<LoadTallies> {
  const now = today();
  const out: LoadTallies = { 7: emptyTally(), 28: emptyTally() };
  const sets = await prisma.strengthSet.findMany({
    where: { isWarmup: false, strengthSession: { session: { userId, status: "COMPLETED", date: { gt: addDays(now, -28), lt: addDays(now, 1) } } } },
    select: { reps: true, isWarmup: true, setType: true, exercise: { select: { name: true, primaryMuscle: true, secondaryMuscles: true } }, strengthSession: { select: { session: { select: { date: true } } } } },
  });
  for (const days of LOAD_DAYS) tallySets(sets.filter((s) => s.strengthSession.session.date > addDays(now, -days)), out[days]);
  return out;
}

/** v3.21 · Lo que el registro de fuerza necesita para funcionar entero sin red: discos, calentamiento, pauta y semanas ya contadas. */
export async function gymContext(userId: string, opts: { excludeSessionId?: string; date?: Date } = {}) {
  const [prefs, weeks, figure] = await Promise.all([getPrefs(userId), weeklySetTallies(userId, opts), figureBody(userId)]);
  return { plates: prefs.plates, warmupSets: prefs.warmupSets, weeklySets: prefs.weeklySets, step: prefs.kgStep, round: prefs.rmRound, weeks, figure };
}
