import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { splitGroupSchema } from "@/lib/finance/split-schema";
import { createSplitGroup, listSplitGroups } from "@/lib/finance/split-service";

/** v3.23 · Gastos compartidos: grupos con quién debe a quién · crear. Solo apuntes de la dueña. */
export const GET = route(async () => {
  const user = await requireUser();
  return listSplitGroups(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await createSplitGroup(user.id, await parseBody(req, splitGroupSchema)), { status: 201 });
});
