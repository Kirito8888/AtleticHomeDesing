import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { eventUpdateSchema } from "@/lib/clubs/events";
import { deleteEvent, updateEvent } from "@/lib/clubs/events-service";

export const PATCH = route(async (req, ctx: RouteContext<"/api/clubs/[id]/events/[eventId]">) => {
  const user = await requireUser();
  const { id, eventId } = await ctx.params;
  const ev = await updateEvent(user, id, eventId, await parseBody(req, eventUpdateSchema));
  return { id: ev.id };
});

/** `?scope=following` borra también los siguientes de la serie semanal. */
export const DELETE = route(async (req, ctx: RouteContext<"/api/clubs/[id]/events/[eventId]">) => {
  const user = await requireUser();
  const { id, eventId } = await ctx.params;
  const scope = new URL(req.url).searchParams.get("scope") === "following" ? "following" : "one";
  return { ok: true, ...(await deleteEvent(user, id, eventId, scope)) };
});
