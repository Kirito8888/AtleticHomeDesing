import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { runUpCheckSchema } from "@/lib/training/run-up-schema";
import { addRunUpCheck } from "@/lib/training/run-up-service";

/** v3.27 · Apuntar una vez que se usó el talonamiento. */
export const POST = route(async (req, ctx: RouteContext<"/api/training/run-ups/[id]/checks">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await addRunUpCheck(user.id, id, await parseBody(req, runUpCheckSchema)), { status: 201 });
});
