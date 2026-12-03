import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { resolveSchema } from "@/lib/nutrition/recurring";
import { resolveDraft } from "@/lib/nutrition/recurring-service";

/** «Anotar» u «Hoy no» sobre el borrador de un día (idempotente). Solo POST. */
export const POST = route(async (req, ctx: RouteContext<"/api/nutrition/recurring/[id]/resolve">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const b = await parseBody(req, resolveSchema);
  return resolveDraft(user.id, id, b.date, b.action);
});
