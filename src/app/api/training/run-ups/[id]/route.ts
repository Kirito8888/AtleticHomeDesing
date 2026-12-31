import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { runUpSchema } from "@/lib/training/run-up-schema";
import { deleteRunUp, updateRunUp } from "@/lib/training/run-up-service";

type Ctx = RouteContext<"/api/training/run-ups/[id]">;

/** v3.27 · Cambiar o borrar un talonamiento propio (otra cuenta = 404). */
export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await updateRunUp(user.id, id, await parseBody(req, runUpSchema));
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteRunUp(user.id, id);
  return { ok: true };
});
