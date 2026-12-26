import { route } from "@/lib/api";
import { listBackups } from "@/lib/admin/backup-files";
import { requireAdmin } from "@/lib/auth/admin";

/** v3.14 · Copias cifradas que hay en el servidor (nombre, fecha y tamaño). Solo administración con segundo factor. */
export const GET = route(async () => {
  await requireAdmin();
  return listBackups();
});
