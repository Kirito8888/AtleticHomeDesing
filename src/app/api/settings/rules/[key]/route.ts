import { NextResponse } from "next/server";
import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteRule, updateRule } from "@/lib/rules/athlete-rules-service";

const patch = z.object({ enabled: z.boolean().optional(), params: z.unknown().optional(), message: z.string().max(500).nullable().optional() }).strict();

/** Editar o activar/desactivar una regla propia. Ajena o inexistente → 404. */
export const PATCH = route(async (req, ctx: RouteContext<"/api/settings/rules/[key]">) => {
  const user = await requireUser();
  const { key } = await ctx.params;
  const body = await parseBody(req, patch);
  await updateRule(user.id, key, body);
  return { ok: true };
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/settings/rules/[key]">) => {
  const user = await requireUser();
  const { key } = await ctx.params;
  await deleteRule(user.id, key);
  return new NextResponse(null, { status: 204 });
});
