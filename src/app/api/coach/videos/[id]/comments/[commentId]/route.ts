import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteCommentAsAuthor } from "@/lib/training/throw-video-share-service";

/** v3.28 · La entrenadora borra un comentario suyo, mientras el vídeo siga compartido. */
export const DELETE = route(async (_req, ctx: RouteContext<"/api/coach/videos/[id]/comments/[commentId]">) => {
  const user = await requireUser();
  const { id, commentId } = await ctx.params;
  await deleteCommentAsAuthor(user, id, commentId);
  return { ok: true };
});
