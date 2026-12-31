import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { joinRide, leaveRide } from "@/lib/clubs/board-service";

type Ctx = RouteContext<"/api/clubs/[id]/events/[eventId]/rides/[rideId]/seat">;

/** Apuntarme a un coche. */
export const PUT = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id, eventId, rideId } = await ctx.params;
  await joinRide(user, id, eventId, rideId);
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id, eventId, rideId } = await ctx.params;
  await leaveRide(user, id, eventId, rideId);
  return { ok: true };
});
