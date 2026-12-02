import { z } from "zod";

import { enforceRateLimit, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { recipeTextToDraft } from "@/lib/nutrition/recipe-draft";

const body = z.object({ text: z.string().max(20_000) });

/** v3.4 NC3 · Texto pegado de una receta → borrador (IA local). No guarda nada ni descarga ninguna URL. Solo POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("aiGenerate", user.id);
  return recipeTextToDraft(user.id, (await parseBody(req, body)).text);
});
