import { enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { exportApkg } from "@/lib/study/anki/anki-service";

/** v3.24 · Descarga un mazo propio para Anki. `?progress=0` = sin tus fechas de repaso (para dárselo a otra persona). */
export const GET = route(async (req, ctx: RouteContext<"/api/study/decks/[id]/anki">) => {
  const user = await requireUser();
  await enforceRateLimit("import", user.id);
  const { id } = await ctx.params;
  const { name, bytes } = await exportApkg(user.id, id, new URL(req.url).searchParams.get("progress") !== "0");
  const file = `${name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "mazo"}.apkg`;
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="mazo.apkg"; filename*=UTF-8''${encodeURIComponent(file)}` },
  });
});
