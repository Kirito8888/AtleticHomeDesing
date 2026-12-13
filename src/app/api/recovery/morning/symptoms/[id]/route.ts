import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteSymptom, updateSymptom } from "@/lib/recovery/morning-service";

// v3.8 AT5 · Solo la dueña: lo ajeno da 404.
export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return updateSymptom(user.id, id, await parseBody(req, z.object({}).passthrough()));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  await deleteSymptom(user.id, id);
  return { ok: true };
});
