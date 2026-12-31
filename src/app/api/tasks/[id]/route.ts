import { ApiError, parsePatchBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { taskPatchSchema } from "@/lib/planning/schemas";
import { patchTask } from "@/lib/planning/task-service";
import { prisma } from "@/lib/prisma";

type Ctx = RouteContext<"/api/tasks/[id]">;

export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return patchTask(user.id, id, await parsePatchBody(req, taskPatchSchema));
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { count } = await prisma.task.deleteMany({ where: { id, userId: user.id } });
  if (!count) throw new ApiError(404, "Tarea no encontrada");
  return { ok: true };
});
