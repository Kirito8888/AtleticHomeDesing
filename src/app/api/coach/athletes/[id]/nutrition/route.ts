import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { isoDayOr, proNutritionDay, proNutritionReport } from "@/lib/nutrition/pro-view";

/**
 * v3.6 NC12 · Nutrición de una clienta para su profesional (solo lectura): diario del día `date`, objetivos e informe
 * (`from`/`to`, por defecto 7 días). Sin vínculo u otro club → 404; sin ámbito NUTRITION o sin consentimiento → 403.
 */
export const GET = route(async (req, ctx: RouteContext<"/api/coach/athletes/[id]/nutrition">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const day = await proNutritionDay(user, id, isoDayOr(q.get("date")));
  const report = await proNutritionReport(user, id, q.get("from") ?? undefined, q.get("to") ?? undefined);
  return { day, report };
});
