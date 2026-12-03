import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { createProNote, listProNotes } from "@/lib/nutrition/pro-notes-service";
import { z } from "zod";

/** v3.6 NC14 · Notas privadas de la profesional sobre una clienta: solo las ve su autora (la clienta no tiene ruta). */
export const GET = route(async (_req, ctx: RouteContext<"/api/coach/athletes/[id]/notes">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return { notes: await listProNotes(user, id) };
});

export const POST = route(async (req, ctx: RouteContext<"/api/coach/athletes/[id]/notes">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return createProNote(user, id, await parseBody(req, z.object({ text: z.string() })));
});
