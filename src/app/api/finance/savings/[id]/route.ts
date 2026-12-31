import { parsePatchBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { today, toIsoDay } from "@/lib/dates";
import { savingsPatchSchema } from "@/lib/finance/savings-schema";
import { deleteSavingsGoal, updateSavingsGoal } from "@/lib/finance/savings-service";

type Ctx = RouteContext<"/api/finance/savings/[id]">;

export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await updateSavingsGoal(user.id, id, await parsePatchBody(req, savingsPatchSchema), toIsoDay(today()));
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteSavingsGoal(user.id, id);
  return { ok: true };
});
