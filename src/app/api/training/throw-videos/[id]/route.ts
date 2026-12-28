import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { measureSchema } from "@/lib/training/throw-video-measure-schema";
import { assignThrowVideo, deleteThrowVideo, markThrowVideo, measureThrowVideo, readThrowVideo } from "@/lib/training/throw-video-service";

type Ctx = RouteContext<"/api/training/throw-videos/[id]">;

/** v3.16 V1 · Se descifra al vuelo, solo para la dueña (cualquier otra cuenta = 404); nunca en caché. */
export const GET = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { mime, bytes } = await readThrowVideo(user.id, id);
  return new Response(bytes, { headers: { "Content-Type": mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
});

const patch = z.union([
  z.object({ attemptId: z.string().min(1).max(40) }).strict(),
  z.object({ releaseS: z.number().min(0).max(3600), captureFps: z.number().min(1).max(1000) }).strict(),
  z.object({ measure: measureSchema.nullable() }).strict(),
]);

/** Asigna un vídeo «sin intento» a un intento de su misma sesión, guarda la suelta y los fps (v3.17 V2), o las medidas (v3.18 V3). */
export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, patch);
  if ("attemptId" in body) await assignThrowVideo(user.id, id, body.attemptId);
  else if ("measure" in body) await measureThrowVideo(user.id, id, body.measure);
  else await markThrowVideo(user.id, id, body);
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteThrowVideo(user.id, id);
  return { ok: true };
});
