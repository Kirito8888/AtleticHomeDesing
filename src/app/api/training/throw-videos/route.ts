import { NextResponse } from "next/server";
import { z } from "zod";

import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { addThrowVideo, videoUsage } from "@/lib/training/throw-video-service";

/**
 * v3.16 V1 · Vídeos de lanzamientos. Solo la dueña: `?athleteId=` de otra persona = 404.
 * GET: espacio usado. POST ?attemptId=&durationMs=: el cuerpo es el MP4 ya cortado en el navegador (sin formulario, para
 * cifrarlo según llega y no tenerlo entero en memoria).
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  const other = req.nextUrl.searchParams.get("athleteId");
  if (other && other !== user.id) throw new ApiError(404, "No encontrado");
  return videoUsage(user.id);
});

const query = z.object({ attemptId: z.string().min(1).max(40), durationMs: z.coerce.number().int().min(1).max(3_600_000) });

export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("throwVideoUpload", user.id);
  if ((req.headers.get("content-type") ?? "").split(";")[0].trim() !== "video/mp4") throw new ApiError(415, "Se esperaba un vídeo MP4");
  const { attemptId, durationMs } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
  const bytes = Number(req.headers.get("content-length") ?? 0);
  if (!Number.isInteger(bytes) || bytes <= 0 || !req.body) throw new ApiError(400, "Falta el vídeo");
  return NextResponse.json(await addThrowVideo(user.id, attemptId, req.body as unknown as AsyncIterable<Uint8Array>, { bytes, durationMs }), { status: 201 });
});
