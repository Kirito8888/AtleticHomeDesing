import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteRunUpCheck } from "@/lib/training/run-up-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/training/run-ups/[id]/checks/[checkId]">) => {
  const user = await requireUser();
  const { id, checkId } = await ctx.params;
  await deleteRunUpCheck(user.id, id, checkId);
  return { ok: true };
});
