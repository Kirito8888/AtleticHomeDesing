import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { CONSENT_TEXT } from "@/lib/privacy/service";
import { auditContext } from "@/lib/security/audit";
import { shareVideo, unshareVideo } from "@/lib/training/throw-video-share-service";

type Ctx = RouteContext<"/api/training/throw-videos/[id]/shares">;
const coachId = z.string().min(1).max(40);

/** v3.28 · Comparte este vídeo con una entrenadora. Sin la casilla marcada y la versión vigente del texto, 400. */
export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, z.object({ coachId, consent: z.literal(true), version: z.literal(CONSENT_TEXT.COACH_VIDEO.version, { error: "El texto ha cambiado: recarga la página" }) }).strict());
  await shareVideo(user.id, id, body.coachId, auditContext(req.headers));
  return { ok: true };
});

/** ?coachId= · Deja de compartirlo: desde la siguiente petición ya no lo ve. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await unshareVideo(user.id, id, coachId.parse(req.nextUrl.searchParams.get("coachId") ?? ""), auditContext(req.headers));
  return { ok: true };
});
