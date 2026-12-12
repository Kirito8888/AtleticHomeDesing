import { NextResponse } from "next/server";

import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createRule, listRules } from "@/lib/rules/athlete-rules-service";

/** v3.7 AT1b · «Mis reglas» de aviso: solo de la dueña. */
export const GET = route(async () => {
  const user = await requireUser();
  return listRules(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await req.json().catch(() => null);
  await createRule(user.id, body);
  return NextResponse.json({ ok: true }, { status: 201 });
});
