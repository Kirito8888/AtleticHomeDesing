import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser, resolveAthleteId } from "@/lib/auth/session";
import { dateOnly } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { recomputeSessionsTss } from "@/lib/training/service";

/** Recalcula TSS y PMC desde `from` (por defecto, todo el historial) con los umbrales de cada fecha. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, z.object({ athleteId: z.string().optional(), from: isoDate.optional() }));
  const userId = await resolveAthleteId(user, body.athleteId, "LOAD", "write");
  const r = await recomputeSessionsTss(userId, body.from ? dateOnly(body.from) : undefined);
  // Una entrenadora no debe poder deducir cuántas sesiones de Strava tiene la atleta: solo los conteos sin Strava.
  return userId === user.id ? r : { sessions: r.visibleSessions, changed: r.visibleChanged };
});
