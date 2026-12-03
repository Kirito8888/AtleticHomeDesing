import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { withdrawMenu } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Retira un menú enviado (solo POST); lo que la clienta ya aceptó se queda en su plan. */
export const POST = route(async (_req, ctx: RouteContext<"/api/coach/menus/[menuId]/withdraw">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  await withdrawMenu(user, menuId);
  return { ok: true };
});
