import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { sharedPlanIcs } from "@/lib/managed/plan-share-service";
import { clientIp } from "@/lib/rate-limit";

/** v3.11 E5 · Calendario del mismo enlace (mismo token, misma caducidad). Solo títulos, fechas y lugar: nada de salud. */
export const GET = route<RouteContext<"/api/shared/plan/[token]/ics">>(async (req, ctx) => {
  await enforceRateLimit("planShare", clientIp(req.headers));
  const { token } = await ctx.params;
  const ics = await sharedPlanIcs(token);
  if (!ics) throw new ApiError(404, "Este enlace no existe o ha caducado. Pide uno nuevo a tu entrenadora.");
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="plan.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
});
