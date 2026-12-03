import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { scheduleSchema } from "@/lib/nutrition/fasting";
import { deleteSchedule, putSchedule } from "@/lib/nutrition/fasting-service";

/** Horario previsto de ayuno: no arranca solo, «Hoy» ofrece empezarlo. */
export const PUT = route(async (req) => {
  const user = await requireUser();
  return putSchedule(user.id, await parseBody(req, scheduleSchema));
});

export const DELETE = route(async () => {
  const user = await requireUser();
  await deleteSchedule(user.id);
  return { ok: true };
});
