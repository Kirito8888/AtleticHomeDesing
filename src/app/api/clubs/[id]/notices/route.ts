import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createNotice, listNotices } from "@/lib/clubs/board-service";
import { noticeSchema } from "@/lib/clubs/events";

export const GET = route(async (_req, ctx: RouteContext<"/api/clubs/[id]/notices">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return await listNotices(user, id);
});

/** Publicar un aviso (solo staff). No admite respuestas. */
export const POST = route(async (req, ctx: RouteContext<"/api/clubs/[id]/notices">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await createNotice(user, id, (await parseBody(req, noticeSchema)).body), { status: 201 });
});
