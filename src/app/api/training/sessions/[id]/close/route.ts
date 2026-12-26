import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { assertHealthConsent } from "@/lib/privacy/health-consent";
import { closeSession } from "@/lib/training/close-service";

type Ctx = RouteContext<"/api/training/sessions/[id]/close">;

/** v3.8 AT6 · Cierre rápido (solo la dueña; ajena = 404). Solo POST: la bandeja sin red lo reenvía con su `clientKey`. */
export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, z.object({}).passthrough());
  // v3.15 · el dolor es salud; cerrar la sesión sin él no necesita nada
  if (body.zones && Object.keys(body.zones).length) await assertHealthConsent(user.id);
  return closeSession(user.id, id, body);
});
