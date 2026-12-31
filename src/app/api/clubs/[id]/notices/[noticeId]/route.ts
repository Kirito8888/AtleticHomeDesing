import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteNotice } from "@/lib/clubs/board-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/clubs/[id]/notices/[noticeId]">) => {
  const user = await requireUser();
  const { id, noticeId } = await ctx.params;
  await deleteNotice(user, id, noticeId);
  return { ok: true };
});
