import { NextResponse } from "next/server";
import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { COMMENT_MAX } from "@/lib/training/throw-video";
import { addVideoComment, sharedComments } from "@/lib/training/throw-video-share-service";

type Ctx = RouteContext<"/api/coach/videos/[id]/comments">;

/** v3.28 · Mis comentarios de este vídeo. El visor la repite para saber si sigue compartido (404 = ya no). */
export const GET = route(async (_req, ctx: Ctx) => sharedComments(await requireUser(), (await ctx.params).id));

export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, z.object({ body: z.string().trim().min(1).max(COMMENT_MAX), atMs: z.number().int().min(0).max(3_600_000).nullable() }).strict());
  await addVideoComment(user, id, body);
  return NextResponse.json({ ok: true }, { status: 201 });
});
