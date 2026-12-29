import { ApiError, route } from "@/lib/api";
import { disconnectDrive, driveStatus, startDriveUpload } from "@/lib/admin/backup-drive";
import { requireAdmin } from "@/lib/auth/admin";
import { auditContext } from "@/lib/security/audit";

/** v3.19 · Copias a Google Drive: estado (sin el token). Solo administración con segundo factor, como todo lo de aquí. */
export const GET = route(async () => {
  await requireAdmin();
  return driveStatus();
});

/** «Subir ahora»: en segundo plano (puede tardar minutos). */
export const POST = route(async () => {
  await requireAdmin();
  const s = await driveStatus();
  if (!s.configured || !s.connected) throw new ApiError(409, "Google Drive no está conectado");
  startDriveUpload();
  return { started: true };
});

export const DELETE = route(async (req) => {
  const user = await requireAdmin();
  return disconnectDrive(user.id, fetch, auditContext(req.headers));
});
