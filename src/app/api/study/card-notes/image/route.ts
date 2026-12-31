import { NextResponse } from "next/server";

import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { CARD_IMAGE_BYTES } from "@/lib/study/cards/image-service";
import { imageNoteSchema } from "@/lib/study/cards/note-schema";
import { createImageNote } from "@/lib/study/cards/note-service";

/** v3.24 · Imagen con zonas tapadas (multipart: `file` y `data` en JSON): una tarjeta por zona. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("photoUpload", user.id);
  if (Number(req.headers.get("content-length") ?? 0) > CARD_IMAGE_BYTES + 64 * 1024) throw new ApiError(413, "La imagen ocupa demasiado (máx. 8 MB)");
  const form = await req.formData().catch(() => {
    throw new ApiError(400, "Se esperaba multipart/form-data");
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Falta la imagen");
  let data: unknown;
  try {
    data = JSON.parse(String(form.get("data") ?? ""));
  } catch {
    throw new ApiError(400, "Datos no válidos");
  }
  const p = imageNoteSchema.parse(data);
  return NextResponse.json(await createImageNote(user.id, new Uint8Array(await file.arrayBuffer()), p), { status: 201 });
});
