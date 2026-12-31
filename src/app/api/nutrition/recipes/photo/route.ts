import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { sniffFile } from "@/lib/files/sealed-files";
import { recipePhotoToDraft } from "@/lib/nutrition/recipe-draft";

const MAX = 10 * 1024 * 1024;

/** v3.25 · Foto de una receta (o un plato) → borrador de receta (IA local). La foto no se guarda. Solo POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("aiGenerate", user.id);
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Falta la foto");
  if (file.size > MAX) throw new ApiError(413, "La foto supera 10 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffFile(buf);
  if (mime !== "image/jpeg" && mime !== "image/png") throw new ApiError(415, "Se esperaba una foto JPEG o PNG");
  return recipePhotoToDraft(user.id, { mime, base64: buf.toString("base64") });
});
