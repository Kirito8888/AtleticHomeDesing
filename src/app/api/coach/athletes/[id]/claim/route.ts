import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { activeClaim, createClaim, createClaimSchema, revokeClaim } from "@/lib/managed/claim-service";
import { auditContext } from "@/lib/security/audit";

type Ctx = { params: Promise<{ id: string }> };

/** v3.13 E10 · Enlace de un solo uso para que la atleta reclame su ficha: estado · crear (sustituye al anterior) · anular. Otra entrenadora → 404. */
export const GET = route(async (_req, { params }: Ctx) => ({ claim: await activeClaim(await requireUser(), (await params).id) }));

export const POST = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json(await createClaim(user, id, await parseBody(req, createClaimSchema), auditContext(req.headers)), { status: 201, headers: { "cache-control": "no-store" } });
});

export const DELETE = route(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  await revokeClaim(user, (await params).id);
  return { ok: true };
});
