import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { offerRide } from "@/lib/clubs/board-service";
import { rideSchema } from "@/lib/clubs/events";

/** Ofrecer mi coche para un evento (mayores de edad; punto de encuentro de una lista cerrada). */
export const PUT = route(async (req, ctx: RouteContext<"/api/clubs/[id]/events/[eventId]/rides">) => {
  const user = await requireUser();
  const { id, eventId } = await ctx.params;
  return await offerRide(user, id, eventId, await parseBody(req, rideSchema));
});
