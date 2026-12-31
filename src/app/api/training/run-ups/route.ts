import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { runUpSchema } from "@/lib/training/run-up-schema";
import { createRunUp } from "@/lib/training/run-up-service";

/** v3.27 · Crear un talonamiento propio. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await createRunUp(user.id, await parseBody(req, runUpSchema)), { status: 201 });
});
