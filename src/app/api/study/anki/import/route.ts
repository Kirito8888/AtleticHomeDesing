import { NextResponse } from "next/server";

import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { importApkg } from "@/lib/study/anki/anki-service";
import { ANKI_LIMITS } from "@/lib/study/anki/read";

/**
 * v3.24 · Trae un `.apkg` (multipart: `file`, `dryRun`, `progress`). Con `dryRun=1` solo cuenta: es el borrador que se confirma.
 * 422 = no es un mazo de Anki o es demasiado grande para traerlo de una vez.
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("import", user.id);
  if (Number(req.headers.get("content-length") ?? 0) > ANKI_LIMITS.file + 64 * 1024) throw new ApiError(413, "El fichero supera 50 MB");
  const form = await req.formData().catch(() => {
    throw new ApiError(400, "Se esperaba multipart/form-data");
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Falta el fichero");
  if (file.size > ANKI_LIMITS.file) throw new ApiError(413, "El fichero supera 50 MB");
  const dryRun = form.get("dryRun") === "1";
  const r = await importApkg(user.id, new Uint8Array(await file.arrayBuffer()), { dryRun, progress: form.get("progress") !== "0" });
  return NextResponse.json(r, { status: dryRun ? 200 : 201 });
});
