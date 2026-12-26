import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteMark } from "@/lib/managed/tracking-service";

/** Borra una marca anotada a mano de una ficha propia. Otra entrenadora → 404. */
export const DELETE = route(async (_req, { params }: { params: Promise<{ id: string; markId: string }> }) => {
  const user = await requireUser();
  const { id, markId } = await params;
  await deleteMark(user, id, markId);
  return { ok: true };
});
