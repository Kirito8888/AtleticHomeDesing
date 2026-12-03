import { enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { renderNutritionReportHtml } from "@/lib/nutrition/report-pdf";
import { nutritionReport } from "@/lib/nutrition/report-service";
import { assertPdfCapacity, renderPdf } from "@/lib/study/pdf-render";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * `GET /api/nutrition/informe/pdf?from&to` · Informe de nutrición del rango en PDF (para una profesional). Solo la dueña, solo dieta.
 * Errores: 401 · 429 (`export`, 5/h) · 503 sin Chromium o generador ocupado. Nada se guarda.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("export", user.id);
  assertPdfCapacity();
  const sp = new URL(req.url).searchParams;
  const r = await nutritionReport(user.id, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
  const pdf = await renderPdf(renderNutritionReportHtml(r));
  return new Response(pdf.buffer as ArrayBuffer, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="informe-nutricion-${r.from}_${r.to}.pdf"`, "Cache-Control": "no-store" },
  });
});
