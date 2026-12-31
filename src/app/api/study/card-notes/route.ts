import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { clozeNoteSchema } from "@/lib/study/cards/note-schema";
import { createClozeNote } from "@/lib/study/cards/note-service";

/** v3.24 · Frase con huecos (`{{c1::…}}`) en un mazo propio: una tarjeta por hueco. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await createClozeNote(user.id, await parseBody(req, clozeNoteSchema)), { status: 201 });
});
