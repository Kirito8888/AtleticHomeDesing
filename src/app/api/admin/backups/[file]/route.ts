import { enforceRateLimit, route } from "@/lib/api";
import { openBackup } from "@/lib/admin/backup-files";
import { requireAdmin } from "@/lib/auth/admin";
import { auditContext } from "@/lib/security/audit";

/** v3.14 · Descarga de una copia, tal como está: cifrada con age. Solo administración con segundo factor. */
export const GET = route(async (req, { params }: { params: Promise<{ file: string }> }) => {
  const user = await requireAdmin();
  await enforceRateLimit("backupDownload", user.id);
  const { stream, bytes, name } = await openBackup(user.id, (await params).file, auditContext(req.headers));
  return new Response(stream, {
    headers: { "content-type": "application/octet-stream", "content-length": String(bytes), "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
});
