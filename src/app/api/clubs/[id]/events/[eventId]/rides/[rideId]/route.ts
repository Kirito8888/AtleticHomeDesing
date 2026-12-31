import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { removeRide } from "@/lib/clubs/board-service";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/clubs/[id]/events/[eventId]/rides/[rideId]">) => {
  const user = await requireUser();
  const { id, eventId, rideId } = await ctx.params;
  await removeRide(user, id, eventId, rideId);
  return { ok: true };
});
