import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteProNote, updateProNote } from "@/lib/nutrition/pro-notes-service";

/** v3.6 NC14 · Editar o borrar una nota propia; la de otra profesional o de otra clienta → 404. */
export const PATCH = route(async (req, ctx: RouteContext<"/api/coach/athletes/[id]/notes/[noteId]">) => {
  const user = await requireUser();
  const { id, noteId } = await ctx.params;
  return updateProNote(user, id, noteId, await parseBody(req, z.object({ text: z.string() })));
});

export const DELETE = route(async (_req, ctx: RouteContext<"/api/coach/athletes/[id]/notes/[noteId]">) => {
  const user = await requireUser();
  const { id, noteId } = await ctx.params;
  await deleteProNote(user, id, noteId);
  return { ok: true };
});
