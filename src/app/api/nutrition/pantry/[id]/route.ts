import { ApiError, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { pantryPatchSchema } from "@/lib/nutrition/pantry-service";
import { prisma } from "@/lib/prisma";

export const PATCH = route(async (req, ctx: RouteContext<"/api/nutrition/pantry/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { grams } = await parseBody(req, pantryPatchSchema);
  const { count } = await prisma.pantryItem.updateMany({ where: { id, userId: user.id }, data: { grams } });
  if (!count) throw new ApiError(404, "No encontrado");
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/nutrition/pantry/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { count } = await prisma.pantryItem.deleteMany({ where: { id, userId: user.id } });
  if (!count) throw new ApiError(404, "No encontrado");
  return { ok: true };
});
