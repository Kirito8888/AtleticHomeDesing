import { NextResponse } from "next/server";
import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { respondShare, revokeShare } from "@/lib/nutrition/share-service";

/** v3.6 NC12 · La destinataria acepta (se crea su copia) o rechaza un envío. Ajeno, caducado o ya resuelto → 404. */
export const PATCH = route(async (req, ctx: RouteContext<"/api/nutrition/shares/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { action } = await parseBody(req, z.object({ action: z.enum(["accept", "reject"]) }));
  return respondShare(user, id, action);
});

/** Quien lo envió anula un envío o enlace pendiente. Ajeno o ya resuelto → 404. */
export const DELETE = route(async (_req, ctx: RouteContext<"/api/nutrition/shares/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await revokeShare(user, id);
  return new NextResponse(null, { status: 204 });
});
