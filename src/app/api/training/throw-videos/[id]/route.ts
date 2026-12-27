import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { assignThrowVideo, deleteThrowVideo, readThrowVideo } from "@/lib/training/throw-video-service";

type Ctx = RouteContext<"/api/training/throw-videos/[id]">;

/** v3.16 V1 · Se descifra al vuelo, solo para la dueña (cualquier otra cuenta = 404); nunca en caché. */
export const GET = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { mime, bytes } = await readThrowVideo(user.id, id);
  return new Response(bytes, { headers: { "Content-Type": mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
});

/** Asigna un vídeo «sin intento» a un intento de su misma sesión. */
export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { attemptId } = await parseBody(req, z.object({ attemptId: z.string().min(1).max(40) }).strict());
  await assignThrowVideo(user.id, id, attemptId);
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteThrowVideo(user.id, id);
  return { ok: true };
});
