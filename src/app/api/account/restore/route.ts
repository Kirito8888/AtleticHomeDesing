import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { isEmptyAccount, restoreExport } from "@/lib/account/restore";
import { assertHealthConsent } from "@/lib/privacy/health-consent";
import { requireUser } from "@/lib/auth/session";

const MAX_BYTES = 50 * 1024 * 1024;

/** GET: ¿la cuenta está vacía? · POST: restaura un JSON de «Descargar mis datos» (solo en cuenta vacía). */
export const GET = route(async () => {
  const user = await requireUser();
  return { empty: await isEmptyAccount(user.id) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  await enforceRateLimit("import", user.id);
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Falta el fichero");
  if (file.size > MAX_BYTES) throw new ApiError(413, "El fichero supera 50 MB");
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new ApiError(400, "El fichero no es un JSON válido");
  }
  const d = data as { recovery?: object; training?: { sessions?: { feelings?: unknown }[] } } | null;
  const filled = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.values(v).some(filled) : v != null);
  // v3.15 · un fichero con salud necesita el consentimiento; uno sin ella, no
  if (filled(d?.recovery) || (Array.isArray(d?.training?.sessions) && d.training.sessions.some((s) => filled(s?.feelings)))) await assertHealthConsent(user.id);
  return restoreExport(user.id, data);
});
