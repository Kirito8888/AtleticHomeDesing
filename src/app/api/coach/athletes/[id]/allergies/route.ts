import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { assertShared, proAllergies } from "@/lib/nutrition/allergy-pro";

/**
 * v3.6 NC14 · Alergias de la clienta para su profesional (solo lectura). Sin vínculo u otro club → 404; sin ámbito NUTRITION
 * o sin el consentimiento `COACH_ALLERGIES` → 403.
 */
export const GET = route(async (_req, ctx: RouteContext<"/api/coach/athletes/[id]/allergies">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const a = await proAllergies(user, id);
  assertShared(a);
  return a;
});
