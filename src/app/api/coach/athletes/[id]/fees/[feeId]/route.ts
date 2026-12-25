import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { fichaFeeUpdateSchema } from "@/lib/managed/fees";
import { deleteFichaFee, setFichaFeeStatus } from "@/lib/managed/fees-service";

type Ctx = { params: Promise<{ id: string; feeId: string }> };

/** Pagada / pendiente. Otra entrenadora → 404. */
export const PATCH = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id, feeId } = await params;
  await setFichaFeeStatus(user, id, feeId, await parseBody(req, fichaFeeUpdateSchema));
  return { ok: true };
});

export const DELETE = route(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  const { id, feeId } = await params;
  await deleteFichaFee(user, id, feeId);
  return { ok: true };
});
