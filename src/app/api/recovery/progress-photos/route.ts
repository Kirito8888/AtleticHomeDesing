import { NextResponse } from "next/server";

import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { today, toIsoDay } from "@/lib/dates";
import { PROGRESS_PHOTO_CEILING } from "@/lib/recovery/body-measures";
import { addProgressPhoto, listProgressPhotos } from "@/lib/recovery/body-measures-service";

/**
 * v3.8 AT7a · Fotos de progreso del domingo (Puerta 0.5). Solo la dueña: `?athleteId=` de otra persona = 404.
 * POST multipart (file, day?): el navegador la reescala y la recodifica (sin EXIF ni ubicación); aquí se comprueba la
 * firma, el tamaño y el número por domingo de Ajustes, y se cifra en disco.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  const other = new URL(req.url).searchParams.get("athleteId");
  if (other && other !== user.id) throw new ApiError(404, "No encontrado");
  return listProgressPhotos(user.id);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("photoUpload", user.id);
  const ceiling = PROGRESS_PHOTO_CEILING.maxMb * 1024 * 1024;
  if (Number(req.headers.get("content-length") ?? 0) > ceiling + 64 * 1024) throw new ApiError(413, `La foto ocupa demasiado (máx. ${PROGRESS_PHOTO_CEILING.maxMb} MB)`);
  const form = await req.formData().catch(() => {
    throw new ApiError(400, "Se esperaba multipart/form-data");
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Falta el campo 'file'");
  if (file.size > ceiling) throw new ApiError(413, `La foto ocupa demasiado (máx. ${PROGRESS_PHOTO_CEILING.maxMb} MB)`);
  const raw = String(form.get("day") ?? "");
  const now = toIsoDay(today());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= now ? raw : now;
  return NextResponse.json(await addProgressPhoto(user.id, Buffer.from(await file.arrayBuffer()), day), { status: 201 });
});
