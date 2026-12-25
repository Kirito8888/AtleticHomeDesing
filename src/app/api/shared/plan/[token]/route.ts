import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { sharedPlanHtml } from "@/lib/managed/plan-share-service";
import { clientIp } from "@/lib/rate-limit";

/**
 * v3.11 E5 · Plan de una atleta sin cuenta. Público a propósito: el secreto es el token de 32 bytes; caduca y se revoca.
 * Solo lectura, HTML sin JavaScript y con una CSP que no deja cargar nada. No existe, caducado o revocado → el mismo 404.
 */
export const GET = route<RouteContext<"/api/shared/plan/[token]">>(async (req, ctx) => {
  await enforceRateLimit("planShare", clientIp(req.headers));
  const { token } = await ctx.params;
  const html = await sharedPlanHtml(token);
  if (!html) throw new ApiError(404, "Este enlace no existe o ha caducado. Pide uno nuevo a tu entrenadora.");
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
