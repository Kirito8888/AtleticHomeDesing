import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteBiomarker, updateBiomarker } from "@/lib/health/biomarker-service";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return updateBiomarker(user.id, id, await parseBody(req, z.object({}).passthrough()));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  await deleteBiomarker(user.id, id);
  return { ok: true };
});
