import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { PLAYER_HEADER } from "@/lib/training/throw-video";
import { readSharedVideo } from "@/lib/training/throw-video-share-service";

/** v3.28 · El vídeo, para la entrenadora con la que se comparte. `[id]` es el de la compartición, no el del vídeo. Nunca en caché. */
export const GET = route(async (req, ctx: RouteContext<"/api/coach/videos/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  // Solo desde el visor: abrir la dirección en una pestaña no lo reproduce ni lo descarga
  if (req.headers.get(PLAYER_HEADER) !== "1") throw new ApiError(404, "Este vídeo ya no está compartido contigo");
  await enforceRateLimit("sharedVideoView", user.id);
  const { mime, bytes } = await readSharedVideo(user, id);
  return new Response(bytes, { headers: { "Content-Type": mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "Content-Disposition": "inline", "Cross-Origin-Resource-Policy": "same-origin" } });
});
