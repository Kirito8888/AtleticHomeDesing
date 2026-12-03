import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { menuDetail } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Detalle de un menú recibido, día por día con sus macros. Ajeno o borrador → 404. */
export const GET = route(async (_req, ctx: RouteContext<"/api/nutrition/menus/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return menuDetail(user, id);
});
