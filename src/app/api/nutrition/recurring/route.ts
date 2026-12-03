import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { recurringCreateSchema } from "@/lib/nutrition/recurring";
import { createRecurring, listRecurring } from "@/lib/nutrition/recurring-service";

/** v3.5 NC7 · Elementos recurrentes de la usuaria (alimento, comida o receta). */
export const GET = route(async () => {
  const user = await requireUser();
  return listRecurring(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await createRecurring(user.id, await parseBody(req, recurringCreateSchema)), { status: 201 });
});
