import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createSymptom, listSymptoms } from "@/lib/recovery/morning-service";

// v3.8 AT5 · Solo la dueña (sin athleteId). Nombre y días van cifrados.
export const GET = route(async () => {
  const user = await requireUser();
  return { items: await listSymptoms(user.id) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return createSymptom(user.id, await parseBody(req, z.object({}).passthrough()));
});
