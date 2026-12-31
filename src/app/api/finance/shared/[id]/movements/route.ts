import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { splitMovementSchema } from "@/lib/finance/split-schema";
import { addSplitMovement } from "@/lib/finance/split-service";

/** v3.23 · Apunta un gasto del grupo o un pago entre dos personas. */
export const POST = route(async (req, ctx: RouteContext<"/api/finance/shared/[id]/movements">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await addSplitMovement(user.id, id, await parseBody(req, splitMovementSchema)), { status: 201 });
});
