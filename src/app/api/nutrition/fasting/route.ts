import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { fastStartSchema } from "@/lib/nutrition/fasting";
import { fastingOverview, startFast } from "@/lib/nutrition/fasting-service";

/** v3.5 NC7 · Ayuno: estado, historial de 30 días y horario. Menores y sin fecha de nacimiento: sin datos y 403 al escribir. */
export const GET = route(async () => {
  const user = await requireUser();
  return fastingOverview(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await startFast(user.id, await parseBody(req, fastStartSchema)), { status: 201 });
});
