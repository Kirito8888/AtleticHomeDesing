import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { readCardImage } from "@/lib/study/cards/image-service";

/** Imagen de una tarjeta, descifrada al vuelo: solo para su dueña o quien tenga compartido un mazo que la usa. Nunca en caché. */
export const GET = route(async (_req, ctx: RouteContext<"/api/study/card-images/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { mime, bytes } = await readCardImage(user.id, id);
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
});
