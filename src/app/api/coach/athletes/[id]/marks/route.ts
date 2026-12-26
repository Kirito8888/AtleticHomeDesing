import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { addMark } from "@/lib/managed/tracking-service";
import { markSchema } from "@/lib/managed/tracking-schema";

/** Anota una marca (metros o tiempo) de una ficha propia. Otra entrenadora → 404. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json(await addMark(user, id, await parseBody(req, markSchema)), { status: 201 });
});
