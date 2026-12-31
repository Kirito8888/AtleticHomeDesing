import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteCommentAsOwner } from "@/lib/training/throw-video-share-service";

/** v3.28 · La dueña del vídeo quita un comentario. */
export const DELETE = route(async (_req, ctx: RouteContext<"/api/training/throw-videos/[id]/comments/[commentId]">) => {
  const user = await requireUser();
  const { id, commentId } = await ctx.params;
  await deleteCommentAsOwner(user.id, id, commentId);
  return { ok: true };
});
