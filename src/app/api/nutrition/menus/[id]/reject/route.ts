import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { rejectMenu } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Rechaza un menú que aún no se ha aceptado (solo POST). */
export const POST = route(async (_req, ctx: RouteContext<"/api/nutrition/menus/[id]/reject">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await rejectMenu(user, id);
  return { ok: true };
});
