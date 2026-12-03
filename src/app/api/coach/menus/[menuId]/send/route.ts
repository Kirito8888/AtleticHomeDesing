import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { sendMenu } from "@/lib/nutrition/menu-service";
import { auditContext } from "@/lib/security/audit";

/** v3.6 NC13 · Envía el menú a la clienta (solo POST): se congela una copia saneada y le llega como borrador. */
export const POST = route(async (req, ctx: RouteContext<"/api/coach/menus/[menuId]/send">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  await sendMenu(user, menuId, auditContext(req.headers));
  return { ok: true };
});
