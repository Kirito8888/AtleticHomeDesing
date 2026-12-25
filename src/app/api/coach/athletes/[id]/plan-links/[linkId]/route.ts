import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { revokePlanShare } from "@/lib/managed/plan-share-service";

/** Revoca un enlace del plan (la página y el `.ics` dan 404 al momento). Otra entrenadora → 404. */
export const DELETE = route(async (_req, { params }: { params: Promise<{ id: string; linkId: string }> }) => {
  const user = await requireUser();
  const { id, linkId } = await params;
  await revokePlanShare(user, id, linkId);
  return { ok: true };
});
