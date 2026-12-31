import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { today, toIsoDay } from "@/lib/dates";
import { savingsGoalSchema } from "@/lib/finance/savings-schema";
import { createSavingsGoal, listSavings } from "@/lib/finance/savings-service";

/** v3.23 · Metas de ahorro: lista con su cuota mensual · crear. */
export const GET = route(async () => {
  const user = await requireUser();
  return listSavings(user.id, toIsoDay(today()));
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await createSavingsGoal(user.id, await parseBody(req, savingsGoalSchema), toIsoDay(today())), { status: 201 });
});
