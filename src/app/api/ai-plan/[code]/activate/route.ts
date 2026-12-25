import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { activateAiPlan } from "@/lib/ai-plan/service";
import { planTargetOf } from "@/lib/managed/plan-target";

/** Pasa el borrador a los entrenamientos (crea las sesiones planificadas). `?athleteId=`: el de una ficha sin cuenta (lo confirma su entrenadora). */
export const POST = route(async (req, ctx: RouteContext<"/api/ai-plan/[code]/activate">) => {
  const user = await requireUser();
  const { code } = await ctx.params;
  return activateAiPlan(await planTargetOf(user, req), code);
});
