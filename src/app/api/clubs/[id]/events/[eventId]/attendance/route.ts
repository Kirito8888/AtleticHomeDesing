import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { attendanceSchema } from "@/lib/clubs/events";
import { setAttendance } from "@/lib/clubs/events-service";

/** Pasar lista (solo staff del club): quién vino de verdad. */
export const PUT = route(async (req, ctx: RouteContext<"/api/clubs/[id]/events/[eventId]/attendance">) => {
  const user = await requireUser();
  const { id, eventId } = await ctx.params;
  return await setAttendance(user, id, eventId, await parseBody(req, attendanceSchema));
});
