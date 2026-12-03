import { z } from "zod";

import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { adviceFor } from "@/lib/nutrition/advisor-ai";

const body = z.object({ kind: z.enum(["tips", "trends"]) });

/** NC11 · Redacta con la IA local sobre agregados de dieta (consejos o tendencia de 4 semanas). Solo POST; solo la dueña. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("aiGenerate", user.id);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, "Petición no válida");
  return adviceFor(user.id, parsed.data.kind);
});
