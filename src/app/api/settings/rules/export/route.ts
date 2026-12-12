import { route, enforceRateLimit } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { exportRulesFile } from "@/lib/rules/athlete-rules-service";

/** Exporta todas las reglas propias a JSON versionado (`atlenza-rules`, versión 1). */
export const GET = route(async () => {
  const user = await requireUser();
  await enforceRateLimit("export", user.id);
  const now = new Date();
  const body = await exportRulesFile(user.id, { notice: AUTHORSHIP_NOTICE, exportedAt: now.toISOString() });
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="atlenza-reglas-${now.toISOString().slice(0, 10)}.json"`,
      "cache-control": "private, no-store",
    },
  });
});
