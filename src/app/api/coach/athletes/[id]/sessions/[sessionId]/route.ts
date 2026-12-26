import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { trackSession } from "@/lib/managed/tracking-service";
import { sessionOutcomeSchema } from "@/lib/managed/tracking-schema";

/** Anota el resultado de una sesión de una ficha propia (hecha / no hecha, RPE, duración, nota). Otra entrenadora → 404. */
export const PATCH = route(async (req, { params }: { params: Promise<{ id: string; sessionId: string }> }) => {
  const user = await requireUser();
  const { id, sessionId } = await params;
  return trackSession(user, id, sessionId, await parseBody(req, sessionOutcomeSchema));
});
