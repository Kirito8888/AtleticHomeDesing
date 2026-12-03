import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { claimShare } from "@/lib/nutrition/share-service";

/**
 * v3.6 NC12 · Enlace de un solo uso (solo POST: el token va en el cuerpo, nunca en la URL). `confirm: false` = vista previa;
 * `confirm: true` = gasta el enlace y crea la copia. Inválido, caducado, usado o anulado → 404 (mensaje único).
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  const { token, confirm } = await parseBody(req, z.object({ token: z.string().max(100), confirm: z.boolean() }));
  return claimShare(user, token, confirm);
});
