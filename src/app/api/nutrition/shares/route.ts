import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createShare, createShareSchema, shareInbox } from "@/lib/nutrition/share-service";
import { auditContext } from "@/lib/security/audit";

/** v3.6 NC12 · Bandeja de alimentos y recetas compartidos (recibidos pendientes, enviados y con quién puedes compartir). */
export const GET = route(async () => {
  const user = await requireUser();
  return shareInbox(user);
});

/** Comparte por copia un alimento propio o una receta: a una persona con vínculo o con un enlace de un solo uso. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return createShare(user, await parseBody(req, createShareSchema), auditContext(req.headers));
});
