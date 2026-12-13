import { ApiError, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { bodyMeasureSchema } from "@/lib/recovery/body-measures";
import { createMeasure, listMeasures } from "@/lib/recovery/body-measures-service";

/**
 * Perímetros y pliegues (v3.8 AT7a: cifrados). Solo la dueña: no hay lectura para la entrenadora ni el club,
 * así que pedir los de otra persona (`?athleteId=`) da 404, como cualquier dato ajeno.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  const other = new URL(req.url).searchParams.get("athleteId");
  if (other && other !== user.id) throw new ApiError(404, "No encontrado");
  return listMeasures(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return createMeasure(user.id, await parseBody(req, bodyMeasureSchema));
});
