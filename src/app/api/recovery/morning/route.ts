import { z } from "zod";

import { ApiError, parseBody, parseQuery, route } from "@/lib/api";
import { requireUser, resolveAthleteId } from "@/lib/auth/session";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { deleteMorning, listMorning, listSymptoms, listZones, morningView, saveMorning } from "@/lib/recovery/morning-service";

/**
 * v3.8 AT5 · Control de la mañana (salud, cifrado). La dueña: su vista del día. La entrenadora (`athleteId`): solo con
 * `RECOVERY` + `COACH_RECOVERY` (`resolveAthleteId`: sin vínculo o sin consentimiento → 403), solo lectura.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  const q = parseQuery(req, z.object({ date: isoDate.optional(), athleteId: z.string().optional(), from: isoDate.optional(), to: isoDate.optional() }));
  const userId = await resolveAthleteId(user, q.athleteId, "RECOVERY");
  if (userId === user.id && !q.from) return morningView(userId, q.date ?? toIsoDay(today()));
  const to = q.to ?? toIsoDay(today());
  const from = q.from ?? toIsoDay(addDays(dateOnly(to), -29));
  const [zones, symptoms, checks] = await Promise.all([listZones(userId), listSymptoms(userId), listMorning(userId, from, to)]);
  // Para la entrenadora: sin la nota (texto libre) ni los días de cada zona; nombres para leer el dolor por zona
  const own = userId === user.id;
  return {
    zones: zones.map((z) => ({ id: z.id, name: z.name, side: z.side, archived: z.archived, ...(own ? { days: z.days } : {}) })),
    symptoms: symptoms.map((s) => ({ id: s.id, name: s.name, archived: s.archived, ...(own ? { days: s.days } : {}) })),
    checks: checks.map(({ note, ...c }) => (own ? { ...c, note } : c)),
  };
});

/** Guardar el control del día (sustituye al de ese día). Lo usa la bandeja sin red: idempotente por `clientKey`. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return saveMorning(user.id, await parseBody(req, z.object({}).passthrough()));
});

export const DELETE = route(async (req) => {
  const user = await requireUser();
  const q = parseQuery(req, z.object({ date: isoDate.optional() }));
  if (!q.date) throw new ApiError(400, "Falta la fecha");
  await deleteMorning(user.id, q.date);
  return { ok: true };
});
