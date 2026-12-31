import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteSavingsEntry } from "@/lib/finance/savings-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/finance/savings/[id]/entries/[entryId]">) => {
  const user = await requireUser();
  const { id, entryId } = await ctx.params;
  await deleteSavingsEntry(user.id, id, entryId);
  return { ok: true };
});
