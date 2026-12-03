import { enforceRateLimit, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { glucoseImportSchema } from "@/lib/health/series";
import { ingestGlucoseSamples } from "@/lib/health/series-service";

/**
 * NC10 · Muestras de glucosa de `export.xml` (leído en el navegador), en trozos. Cada valor lleva su unidad (mg/dL o mmol/L):
 * un número sin unidad da 422. Idempotente por instante. Solo POST; solo la dueña.
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("import", user.id);
  const samples = await parseBody(req, glucoseImportSchema);
  const r = await ingestGlucoseSamples(user.id, samples);
  return { received: r.received, added: r.added };
});
