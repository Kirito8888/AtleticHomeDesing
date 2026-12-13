import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteMeasure } from "@/lib/recovery/body-measures-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/recovery/body/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteMeasure(user.id, id);
  return { ok: true };
});
