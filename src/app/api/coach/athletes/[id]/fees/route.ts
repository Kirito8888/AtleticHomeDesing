import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { fichaFeeCreateSchema } from "@/lib/managed/fees";
import { createFichaFee, listFichaFees } from "@/lib/managed/fees-service";

type Ctx = { params: Promise<{ id: string }> };

/** Cuotas de una ficha propia (apunte, sin cobro). Otra entrenadora → 404. */
export const GET = route(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  return { fees: await listFichaFees(user, (await params).id) };
});

export const POST = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json(await createFichaFee(user, id, await parseBody(req, fichaFeeCreateSchema)), { status: 201 });
});
