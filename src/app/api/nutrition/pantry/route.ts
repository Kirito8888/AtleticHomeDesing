import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { listPantry, pantryItemSchema, savePantryItem, stockFromShopping } from "@/lib/nutrition/pantry-service";

/** v3.25 · Despensa: listar · apuntar algo · pasar lo comprado de la lista. */
export const GET = route(async () => listPantry((await requireUser()).id));

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, z.union([pantryItemSchema, z.object({ fromShopping: z.literal(true) })]));
  return "fromShopping" in body ? stockFromShopping(user.id) : savePantryItem(user.id, body);
});
