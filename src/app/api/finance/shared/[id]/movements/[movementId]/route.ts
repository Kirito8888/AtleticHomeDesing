import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteSplitMovement } from "@/lib/finance/split-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/finance/shared/[id]/movements/[movementId]">) => {
  const user = await requireUser();
  const { id, movementId } = await ctx.params;
  await deleteSplitMovement(user.id, id, movementId);
  return { ok: true };
});
