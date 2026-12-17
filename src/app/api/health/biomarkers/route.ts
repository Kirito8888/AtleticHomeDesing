import { z } from "zod";

import { parseBody, parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { isoDate } from "@/lib/date-schema";
import { createBiomarker, listBiomarkers } from "@/lib/health/biomarker-service";

// Solo la dueña (sin athleteId ni acceso de la entrenadora). Salud cifrada.
export const GET = route(async (req) => {
  const user = await requireUser();
  const q = parseQuery(req, z.object({ desde: isoDate.optional(), hasta: isoDate.optional() }));
  return { biomarkers: await listBiomarkers(user.id, q.desde, q.hasta) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return createBiomarker(user.id, await parseBody(req, z.object({}).passthrough()));
});
