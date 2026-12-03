import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { fastPatchSchema } from "@/lib/nutrition/fasting";
import { deleteFast, patchFast } from "@/lib/nutrition/fasting-service";

/** Parar (`{stop:true}`) o editar las horas de un ayuno. */
export const PATCH = route(async (req, ctx: RouteContext<"/api/nutrition/fasting/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return patchFast(user.id, id, await parseBody(req, fastPatchSchema));
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/nutrition/fasting/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteFast(user.id, id);
  return { ok: true };
});
