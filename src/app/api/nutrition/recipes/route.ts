import { ApiError, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { recipeSchema } from "@/lib/nutrition/kitchen";
import { prisma } from "@/lib/prisma";

/** Recetas propias con macros por ingredientes. */
export const GET = route(async () => {
  const user = await requireUser();
  return prisma.recipe.findMany({ where: { userId: user.id }, orderBy: { name: "asc" } });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const r = await parseBody(req, recipeSchema);
  // v3.4 NC3 · Un alimento enlazado debe ser tuyo o del catálogo común, nunca de otra persona
  const ids = [...new Set(r.items.flatMap((i) => (i.foodId ? [i.foodId] : [])))];
  if (ids.length) {
    const ok = await prisma.foodProduct.count({ where: { id: { in: ids }, OR: [{ ownerId: null }, { ownerId: user.id }] } });
    if (ok !== ids.length) throw new ApiError(404, "Alimento no encontrado");
  }
  return prisma.recipe.upsert({
    where: { userId_name: { userId: user.id, name: r.name } },
    create: { userId: user.id, name: r.name, servings: r.servings, items: r.items },
    update: { servings: r.servings, items: r.items },
    select: { id: true },
  });
});
