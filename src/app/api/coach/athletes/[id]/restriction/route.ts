import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { setFichaRestriction } from "@/lib/managed/privacy-service";
import { auditContext } from "@/lib/security/audit";

/** `PUT /api/coach/athletes/[id]/restriction` · Limitación del tratamiento (art. 18) de una ficha propia. Otra entrenadora → 404. */
export const PUT = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  const { on } = await parseBody(req, z.object({ on: z.boolean() }).strict());
  await setFichaRestriction(user, id, on, auditContext(req.headers));
  return { ok: true };
});
