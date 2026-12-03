import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { recurringPatchSchema } from "@/lib/nutrition/recurring";
import { deleteRecurring, patchRecurring } from "@/lib/nutrition/recurring-service";

export const PATCH = route(async (req, ctx: RouteContext<"/api/nutrition/recurring/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return patchRecurring(user.id, id, await parseBody(req, recurringPatchSchema));
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/nutrition/recurring/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteRecurring(user.id, id);
  return { ok: true };
});
