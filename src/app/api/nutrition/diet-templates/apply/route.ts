import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { applyDietTemplate } from "@/lib/nutrition/diet-service";

/** NC8 · «Aceptar» una plantilla de dieta: rellena `macroPlan`. Solo-POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const { id } = await parseBody(req, z.object({ id: z.enum(["low-carb", "keto", "mediterranean", "high-protein", "vegetarian"]) }));
  return applyDietTemplate(user.id, id);
});
