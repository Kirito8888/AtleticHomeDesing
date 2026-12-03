import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { acceptMenuSchema } from "@/lib/nutrition/menu";
import { applyMenuToManaged } from "@/lib/nutrition/menu-service";
import { auditContext } from "@/lib/security/audit";

/** v3.6 NC13 · La entrenadora dueña de una ficha sin cuenta aplica el menú (entero o por días) a su plan (solo POST). */
export const POST = route(async (req, ctx: RouteContext<"/api/coach/menus/[menuId]/apply">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  return applyMenuToManaged(user, menuId, await parseBody(req, acceptMenuSchema), auditContext(req.headers));
});
