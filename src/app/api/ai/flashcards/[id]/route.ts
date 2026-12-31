import { z } from "zod";

import { deleteCard, updateCard } from "@/lib/ai/flashcards";
import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";

// Los topes son los de una tarjeta importada; una cara vacía solo vale si lleva imagen (lo mira `updateCard`)
const schema = z.object({ front: z.string().trim().max(4000).optional(), back: z.string().trim().max(8000).optional() }).refine((v) => v.front !== undefined || v.back !== undefined, "Nada que cambiar");

/** Solo la dueña del mazo (una lectora recibe 403). */
export const PATCH = route(async (req, ctx: RouteContext<"/api/ai/flashcards/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return updateCard(user.id, id, await parseBody(req, schema));
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/ai/flashcards/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return deleteCard(user.id, id);
});
