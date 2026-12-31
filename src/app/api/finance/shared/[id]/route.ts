import { parsePatchBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { splitGroupPatchSchema } from "@/lib/finance/split-schema";
import { deleteSplitGroup, updateSplitGroup } from "@/lib/finance/split-service";

type Ctx = RouteContext<"/api/finance/shared/[id]">;

/** Cambiar el nombre, añadir una persona o quitarla (si no tiene apuntes). */
export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await updateSplitGroup(user.id, id, await parsePatchBody(req, splitGroupPatchSchema));
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteSplitGroup(user.id, id);
  return { ok: true };
});
