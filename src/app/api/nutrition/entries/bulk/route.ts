import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { bulkEntries, bulkSchema } from "@/lib/nutrition/diary-bulk";

/** v3.4 NC2 · Copiar, mover o borrar varias tomas: {action, ids, toDate?, toMealType?, clientKey?}. Solo POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return bulkEntries(user.id, await parseBody(req, bulkSchema));
});
