import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteTest } from "@/lib/managed/tracking-service";

/** Borra un test de una ficha propia. Otra entrenadora → 404. */
export const DELETE = route(async (_req, { params }: { params: Promise<{ id: string; testId: string }> }) => {
  const user = await requireUser();
  const { id, testId } = await params;
  await deleteTest(user, id, testId);
  return { ok: true };
});
