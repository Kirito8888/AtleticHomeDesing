import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { importRules } from "@/lib/rules/athlete-rules-service";

/** Solo POST. Sin `accept`: vista previa (nuevas, cambiadas, inválidas). Con `accept: true`: aplica. Nunca borra reglas. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const { file, accept } = await parseBody(req, z.object({ file: z.unknown(), accept: z.boolean().optional() }));
  return importRules(user.id, file, accept === true);
});
