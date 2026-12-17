import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { buildWeekJson, renderWeekMarkdown } from "@/lib/training/week-export";
import { weekExportData } from "@/lib/training/week-export-service";

/**
 * v3.9 AT10 · Exporta una semana (lunes-domingo) de la dueña en markdown o JSON (`format=md|json`).
 * Solo `userId` de la sesión: no hay `athleteId` (otra cuenta no puede pedir la de nadie). Dolor, zonas y medidas solo
 * con `sensitive=1`. El JSON es un plan de AT9 parcial (reimportable) con el registro de lo hecho.
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  await enforceRateLimit("export", user.id);
  const url = new URL(req.url);
  const format = url.searchParams.get("format") ?? "md";
  if (format !== "md" && format !== "json") throw new ApiError(400, "Formato no válido: usa format=md o format=json");
  // Pedir la semana de otra persona no existe: cualquier athleteId = 404 (nunca se lee)
  if (url.searchParams.has("athleteId") && url.searchParams.get("athleteId") !== user.id) throw new ApiError(404, "No encontrado");
  const data = await weekExportData(user.id, {
    week: url.searchParams.get("week"),
    sensitive: url.searchParams.get("sensitive") === "1",
    meso: url.searchParams.get("meso"),
    notice: AUTHORSHIP_NOTICE,
  });
  const name = `atlenza-semana-${data.monday}`;
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
  if (format === "json") {
    return new Response(JSON.stringify(buildWeekJson(data), null, 2), {
      headers: { ...headers, "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}.json"` },
    });
  }
  return new Response(renderWeekMarkdown(data), {
    headers: { ...headers, "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${name}.md"` },
  });
});
