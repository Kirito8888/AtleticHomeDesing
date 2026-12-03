import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createMenu, listMenusFor, saveMenuSchema } from "@/lib/nutrition/menu-service";

/**
 * v3.6 NC13 · Menús que esta profesional ha hecho para una clienta (con cuenta o ficha propia). Sin vínculo u otro club → 404;
 * con vínculo sin el ámbito NUTRITION o sin consentimiento → 403 (una ficha propia no lo necesita).
 */
export const GET = route(async (_req, ctx: RouteContext<"/api/coach/athletes/[id]/menus">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return listMenusFor(user, id);
});

export const POST = route(async (req, ctx: RouteContext<"/api/coach/athletes/[id]/menus">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await createMenu(user, id, await parseBody(req, saveMenuSchema)), { status: 201 });
});
