import { parseBody, route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { reviewName, reviewSchema } from "@/lib/nutrition/reference/names";

/** v3.4 NC1B · Revisa el nombre en español de un alimento de laboratorio (aceptar, editar o volver al original). */
export const PATCH = route(async (req, ctx: RouteContext<"/api/admin/reference-foods/[id]">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  return reviewName(id, await parseBody(req, reviewSchema));
});
