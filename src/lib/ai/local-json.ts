import "server-only";
import { z } from "zod";

import { localChat, localConfig, localHealthy, localLimiter } from "@/lib/ai/local";
import { extractJson, type ChatTurn } from "@/lib/ai/provider";
import { ApiError } from "@/lib/api";

export const LOCAL_AI_DOWN = "La IA local no está disponible ahora. Rellena el formulario a mano.";

/**
 * v3.4 NC3 · Salida JSON validada **solo con la IA local** (nunca `aiFor`: ningún otro proveedor, con o sin LOCAL_AI_ONLY).
 * Sin configurar o sin responder → 503 `ai_local_down`; respuesta fuera de contrato → 502.
 */
export async function localJson<T extends z.ZodType>(
  schema: T,
  p: { system: string; prompt: string; images?: ChatTurn["images"]; temperature?: number },
): Promise<z.infer<T>> {
  const cfg = localConfig();
  if (!cfg || !(await localHealthy(cfg))) throw new ApiError(503, LOCAL_AI_DOWN, { code: "ai_local_down" });
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _ignored;
  const r = await localLimiter.run(() =>
    localChat(cfg, { system: p.system, messages: [{ role: "user", text: p.prompt, images: p.images }], json: jsonSchema, temperature: p.temperature ?? 0.1 }),
  );
  let parsed: unknown;
  try {
    parsed = extractJson(r.text);
  } catch {
    throw new ApiError(502, "La IA local devolvió una respuesta que no se puede leer");
  }
  const ok = schema.safeParse(parsed);
  if (!ok.success) throw new ApiError(502, "La respuesta de la IA local no cumple el formato esperado");
  return ok.data;
}
