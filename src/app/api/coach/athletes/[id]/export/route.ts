import { enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { toIsoDay, today } from "@/lib/dates";
import { exportFicha } from "@/lib/managed/privacy-service";
import { auditContext } from "@/lib/security/audit";

/** `GET /api/coach/athletes/[id]/export` · Ficha entera en JSON (arts. 15 y 20). Solo su entrenadora (otra → 404). El nombre del fichero no lleva el alias. */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  await enforceRateLimit("fichaExport", user.id);
  const { id } = await params;
  const data = await exportFicha(user, id, auditContext(req.headers));
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="atlenza-ficha-${toIsoDay(today())}.json"`, "cache-control": "no-store" },
  });
});
