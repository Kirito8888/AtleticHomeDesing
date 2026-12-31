import { parsePatchBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { notePatchSchema } from "@/lib/study/cards/note-schema";
import { deleteNote, updateNote } from "@/lib/study/cards/note-service";

type Ctx = RouteContext<"/api/study/card-notes/[id]">;

/** Solo la dueña del mazo. Las tarjetas que siguen existiendo conservan su progreso. */
export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return updateNote(user.id, id, await parsePatchBody(req, notePatchSchema));
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return deleteNote(user.id, id);
});
