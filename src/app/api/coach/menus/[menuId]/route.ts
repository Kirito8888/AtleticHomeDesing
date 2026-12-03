import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteMenu, getMenuForAuthor, saveMenuSchema, updateMenu } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Un menú propio de la profesional (el de otra persona → 404). Solo se edita o borra mientras sea borrador. */
export const GET = route(async (_req, ctx: RouteContext<"/api/coach/menus/[menuId]">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  return getMenuForAuthor(user, menuId);
});

export const PUT = route(async (req, ctx: RouteContext<"/api/coach/menus/[menuId]">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  await updateMenu(user, menuId, await parseBody(req, saveMenuSchema));
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/coach/menus/[menuId]">) => {
  const user = await requireUser();
  const { menuId } = await ctx.params;
  await deleteMenu(user, menuId);
  return new NextResponse(null, { status: 204 });
});
