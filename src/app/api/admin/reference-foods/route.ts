import { parseBody, route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { referenceOverview, translatePendingNames } from "@/lib/nutrition/reference/names";
import { z } from "zod";

/** v3.4 NC1B · Estado de los alimentos de laboratorio (CIQUAL/USDA) y borradores de nombres. */
export const GET = route(async () => {
  await requireAdmin();
  return referenceOverview();
});

/** Traduce una tanda de nombres con la IA local (borrador revisable). 503 si no hay IA local. */
export const POST = route(async (req) => {
  await requireAdmin();
  const { max } = await parseBody(req, z.object({ max: z.number().int().min(1).max(100).default(50) }));
  return translatePendingNames(max);
});
