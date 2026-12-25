import { enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { toIsoDay, today } from "@/lib/dates";
import { fichaPlanPrintHtml } from "@/lib/managed/plan-share-service";
import { assertPdfCapacity, renderPdf } from "@/lib/study/pdf-render";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * `GET /api/coach/athletes/[id]/plan/pdf` · Plan de la ficha en PDF, con el alias (nunca el nombre del fichero con él).
 * `?format=html` devuelve la misma hoja para imprimir desde el navegador (sirve aunque el servidor no tenga Chromium).
 * Errores: 401 · 403 tratamiento limitado · 404 otra entrenadora · 429 · 503 sin Chromium o generador ocupado.
 */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  await enforceRateLimit("fichaExport", user.id);
  const html = await fichaPlanPrintHtml(user, (await params).id);
  if (req.nextUrl.searchParams.get("format") === "html") {
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", "Cache-Control": "private, no-store" },
    });
  }
  assertPdfCapacity();
  const pdf = await renderPdf(html);
  return new Response(pdf.buffer as ArrayBuffer, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="plan-entrenamiento-${toIsoDay(today())}.pdf"`, "Cache-Control": "no-store" },
  });
});
