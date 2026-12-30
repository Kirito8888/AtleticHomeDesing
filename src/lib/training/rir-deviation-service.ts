import "server-only";

import { dayView } from "@/lib/ai-plan/day-view";
import { prisma } from "@/lib/prisma";
import { activeRuleOf } from "@/lib/rules/athlete-rules-service";

import { planToBlocks } from "./plan-to-form";
import { planVsDone } from "./plan-vs-done";
import { rirDeviationSuggestion, type RirHistoryItem, type RirSuggestion } from "./rir-deviation";
import { rmContext } from "./rm-service";

/** v3.7 AT4 · ¿Es día de test de RM? (fila «SERIE DE TEST» en el plan o semana marcada en Ajustes). Solo lectura. */
export function isTestDay(day: { week: number | null; content: unknown }, testWeeks: number[] | null): boolean {
  if (day.week != null && testWeeks?.includes(day.week)) return true;
  const blocks = (Array.isArray(day.content) ? day.content : []) as Array<{ kind?: string; rows?: Array<{ exercise?: string }> }>;
  return blocks.some((b) => b.kind === "table" && b.rows?.some((r) => /SERIE DE TEST/i.test(r.exercise ?? "")));
}

export type NextKg = Record<string, RirSuggestion>;
export type NextKgResult = { suggestions: NextKg; testWeek: boolean };

/**
 * Sugerencias de kg para la sesión PLANNED `sessionId` según la desviación de RIR de las sesiones anteriores del
 * mismo ejercicio. Sin regla `rir-deviation` activa → nada. En semana de test → nada (y se avisa). NUNCA escribe:
 * ni la RM, ni el plan, ni la sesión; se aplica en el formulario con «Usar».
 */
export async function nextSessionSuggestions(userId: string, sessionId: string): Promise<NextKgResult> {
  const none: NextKgResult = { suggestions: {}, testWeek: false };
  const day = await prisma.planDay.findFirst({ where: { userId, sessionId } });
  if (!day) return none;
  const ctx = await rmContext(userId);
  const testWeeks = ctx.prefs.rmTestWeeks;
  if (isTestDay(day, testWeeks)) return { suggestions: {}, testWeek: true };
  const rule = await activeRuleOf(userId, "rir-deviation");
  if (!rule) return none;

  const planned = planToBlocks(dayView(day).blocks, ctx).blocks;
  const targets = planned.filter((b) => b.exerciseId).map((b) => ({ b, set: b.sets.find((s) => !s.isWarmup && s.planKg && s.planReps && s.planRir != null) })).filter((t) => t.set);
  if (!targets.length) return none;

  // Días anteriores del plan con la sesión ya hecha (más reciente primero), fuera de semanas de test.
  const past = await prisma.planDay.findMany({
    where: { userId, sessionId: { not: null }, ...(day.date ? { date: { lt: day.date } } : { id: "none" }) },
    orderBy: { date: "desc" },
    take: 40,
  });
  const doneSessions = new Set((await prisma.trainingSession.findMany({ where: { userId, status: "COMPLETED", id: { in: past.map((d) => d.sessionId!) } }, select: { id: true } })).map((s) => s.id));
  const days = past.filter((d) => doneSessions.has(d.sessionId!) && !isTestDay(d, testWeeks));
  if (!days.length) return none;
  const sets = await prisma.strengthSet.findMany({
    where: { strengthSession: { session: { userId, id: { in: days.map((d) => d.sessionId!) } } } },
    select: { setType: true, reps: true, weightKg: true, isWarmup: true, rir: true, rpe: true, exerciseId: true, exercise: { select: { name: true } }, strengthSession: { select: { sessionId: true } } },
    orderBy: { order: "asc" },
  });
  const history = new Map<string, RirHistoryItem[]>();
  for (const d of days) {
    const rows = planVsDone(
      planToBlocks(dayView(d).blocks, ctx).blocks,
      sets.filter((s) => s.strengthSession.sessionId === d.sessionId).map((s) => ({ exerciseId: s.exerciseId, exercise: s.exercise.name, reps: s.reps, weightKg: s.weightKg, isWarmup: s.isWarmup, setType: s.setType, rir: s.rir, rpe: s.rpe })),
    );
    for (const r of rows) {
      if (!r.exerciseId || !r.done?.avgKg || !r.plan) continue;
      history.set(r.exerciseId, [...(history.get(r.exerciseId) ?? []), { date: d.date?.toISOString().slice(0, 10) ?? "", planRir: r.plan.rir, doneRir: r.done.rir, kg: r.done.avgKg, reps: Math.round(r.done.reps / r.done.sets) }]);
    }
  }
  const suggestions: NextKg = {};
  for (const { b, set } of targets) {
    const h = history.get(b.exerciseId!);
    if (!h) continue;
    const s = rirDeviationSuggestion(b.exercise.replace(/\s*·\s*SERIE DE TEST/, ""), h, { kg: set!.planKg!, reps: set!.planReps!, rir: set!.planRir! }, rule.params, { maxPct: ctx.prefs.autoregMaxPct, step: ctx.step, round: ctx.round });
    if (s) suggestions[b.exerciseId!] = s;
  }
  return { suggestions, testWeek: false };
}
