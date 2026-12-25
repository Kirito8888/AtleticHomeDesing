import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { feeIncomeSchema } from "@/lib/managed/fees";
import { acceptFeeIncome } from "@/lib/managed/fees-service";

/** «Aceptar» el borrador: apunta la cuota pagada como ingreso en las finanzas de la entrenadora, una sola vez. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string; feeId: string }> }) => {
  const user = await requireUser();
  const { id, feeId } = await params;
  const { id: transactionId } = await acceptFeeIncome(user, id, feeId, await parseBody(req, feeIncomeSchema));
  return NextResponse.json({ id: transactionId }, { status: 201 });
});
