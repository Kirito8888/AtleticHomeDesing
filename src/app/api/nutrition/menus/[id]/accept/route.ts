import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { acceptMenuSchema } from "@/lib/nutrition/menu";
import { acceptMenu } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Acepta el menú entero o por días hacia el plan de comidas (solo POST; idempotente por día). */
export const POST = route(async (req, ctx: RouteContext<"/api/nutrition/menus/[id]/accept">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return acceptMenu(user, id, await parseBody(req, acceptMenuSchema));
});
