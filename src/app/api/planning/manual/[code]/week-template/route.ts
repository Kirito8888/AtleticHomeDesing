import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { planTargetOf } from "@/lib/managed/plan-target";
import { applyWeekTemplate, saveWeekTemplate, weekTemplateSchema } from "@/lib/planning/manual-plan";

/** Semanas tipo del plan propio: POST guarda la semana `week` con un nombre · PUT aplica una a la semana `week`. Las semanas tipo son siempre de quien llama; el plan, suyo o de una ficha (`?athleteId=`). */
export const POST = route(async (req, ctx: RouteContext<"/api/planning/manual/[code]/week-template">) => {
  const user = await requireUser();
  const { code } = await ctx.params;
  return saveWeekTemplate(await planTargetOf(user, req, "read"), decodeURIComponent(code), await parseBody(req, weekTemplateSchema), user.id);
});

export const PUT = route(async (req, ctx: RouteContext<"/api/planning/manual/[code]/week-template">) => {
  const user = await requireUser();
  const { code } = await ctx.params;
  const { week, templateId } = await parseBody(req, z.object({ week: z.number().int().min(1).max(60), templateId: z.string().max(40) }));
  return applyWeekTemplate(await planTargetOf(user, req), decodeURIComponent(code), week, templateId, user.id);
});
