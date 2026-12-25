import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { planTargetOf } from "@/lib/managed/plan-target";
import { deletePlanMeso } from "@/lib/planning/plan-import/service";

/** Borra un bloque importado (sus sesiones planificadas y competiciones; las hechas se quedan). */
export const DELETE = route(async (req, ctx: RouteContext<"/api/planning/plan/[code]">) => {
  const user = await requireUser();
  const { code } = await ctx.params;
  return deletePlanMeso(await planTargetOf(user, req), decodeURIComponent(code));
});
