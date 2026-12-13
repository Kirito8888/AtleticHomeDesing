import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { closeSession } from "@/lib/training/close-service";

type Ctx = RouteContext<"/api/training/sessions/[id]/close">;

/** v3.8 AT6 · Cierre rápido (solo la dueña; ajena = 404). Solo POST: la bandeja sin red lo reenvía con su `clientKey`. */
export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return closeSession(user.id, id, await parseBody(req, z.object({}).passthrough()));
});
