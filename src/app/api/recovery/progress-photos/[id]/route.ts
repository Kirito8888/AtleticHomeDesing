import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteProgressPhoto, readProgressPhoto } from "@/lib/recovery/body-measures-service";

type Ctx = RouteContext<"/api/recovery/progress-photos/[id]">;

/** v3.8 AT7a · Se descifra al vuelo, solo para la dueña (ajena = 404); nunca en caché. */
export const GET = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { mime, bytes } = await readProgressPhoto(user.id, id);
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await deleteProgressPhoto(user.id, id);
  return { ok: true };
});
