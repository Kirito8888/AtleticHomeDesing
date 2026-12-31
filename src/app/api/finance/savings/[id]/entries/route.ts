import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { today, toIsoDay } from "@/lib/dates";
import { savingsEntrySchema } from "@/lib/finance/savings-schema";
import { addSavingsEntry } from "@/lib/finance/savings-service";

/** v3.23 · Apunta una aportación (o una retirada, en negativo). No mueve dinero entre cuentas. */
export const POST = route(async (req, ctx: RouteContext<"/api/finance/savings/[id]/entries">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await addSavingsEntry(user.id, id, await parseBody(req, savingsEntrySchema), toIsoDay(today()));
  return { ok: true };
});
