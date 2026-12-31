import { z } from "zod";

import { enforceRateLimit, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { MEAL_TEXT_MAX, mealTextToDraft } from "@/lib/nutrition/food-ai";

const body = z.object({ text: z.string().trim().min(2).max(MEAL_TEXT_MAX) });

/** v3.25 · Comida descrita por voz o texto → borrador de alimentos y gramos. No anota nada. Solo POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("aiGenerate", user.id);
  return mealTextToDraft(user.id, (await parseBody(req, body)).text);
});
