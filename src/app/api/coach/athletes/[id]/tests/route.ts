import { NextResponse } from "next/server";

import { ApiError, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { addTest } from "@/lib/managed/tracking-service";
import { testResultSchema } from "@/lib/training/physical-tests";

/** Anota un test físico de una ficha propia (mismo catálogo que las cuentas). Otra entrenadora → 404. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  const input = await parseBody(req, testResultSchema);
  if (input.notes) throw new ApiError(400, "Los tests de una ficha no llevan notas");
  return NextResponse.json(await addTest(user, id, input), { status: 201 });
});
