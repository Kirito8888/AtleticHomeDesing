import "server-only";

import { dayView } from "@/lib/ai-plan/day-view";
import { planDayForSession } from "@/lib/planning/plan-import/service";
import { prisma } from "@/lib/prisma";
import { listZones } from "@/lib/recovery/morning-service";
import { notFromStrava } from "@/lib/strava/policy";

import { isEditableType, sessionToFormInitial, type SessionFormInitial } from "./form-initial";
import { planToBlocks } from "./plan-to-form";
import { rmContext } from "./rm-service";
import { formSessionInclude } from "./session-queries";

/**
 * v3.8 AT6 · Lo que necesita la pantalla de cierre: la sesión precargada (el plan del día si la sesión no tiene series:
 * kg, reps y RIR pedidos), los nombres de los ejercicios y las zonas propias activas. Solo la dueña (ajena = `null`).
 */
export async function closeView(userId: string, id: string) {
  const [session, profile, zones] = await Promise.all([
    prisma.trainingSession.findFirst({ where: { id, userId, ...notFromStrava }, include: formSessionInclude }),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { bodyWeightKg: true } }),
    listZones(userId),
  ]);
  if (!session) return null;
  const planned = session.status === "PLANNED";
  let initial: SessionFormInitial = sessionToFormInitial(session);
  const supported = isEditableType(session.type) || planned;
  if (planned) {
    const plan = await planDayForSession(userId, session.id);
    if (plan && !session.strength?.sets.length) {
      const r = planToBlocks(dayView(plan).blocks, await rmContext(userId));
      if (r.blocks.length) {
        initial = {
          ...initial,
          type: plan.type === "TECHNICAL" || plan.type === "TRACK" ? plan.type : "STRENGTH",
          mixed: plan.type === "MIXED",
          blocks: r.blocks.map((b, i) => ({ key: `plan${i}`, exerciseId: b.exerciseId!, sets: b.sets })),
        };
      }
    }
  }
  const exercises = await prisma.exercise.findMany({ where: { id: { in: (initial.blocks ?? []).map((b) => b.exerciseId) }, OR: [{ userId: null }, { userId }] }, select: { id: true, name: true } });
  return {
    id: session.id,
    status: session.status,
    supported,
    initial,
    bodyWeightKg: session.strength?.bodyWeightKg ?? profile?.bodyWeightKg ?? null,
    exerciseNames: Object.fromEntries(exercises.map((e) => [e.id, e.name])),
    zones: zones.filter((z) => !z.archived),
  };
}
