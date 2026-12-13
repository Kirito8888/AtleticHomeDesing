import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { acceptStep } from "@/lib/recovery/return-step-service";

type Ctx = RouteContext<"/api/recovery/injuries/[id]/protocol/step">;

const bodySchema = z.object({ from: z.number().int().min(0).max(7), to: z.number().int().min(0).max(7) });

/** «Aceptar» el escalón propuesto (subir o bajar): lo único que cambia la fase actual. Solo la dueña; solo-POST. */
export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  return acceptStep(user.id, (await ctx.params).id, await parseBody(req, bodySchema));
});
