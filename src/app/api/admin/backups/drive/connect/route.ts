import { NextResponse } from "next/server";

import { driveAuthorizeUrl } from "@/lib/admin/backup-drive";
import { route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";

/** v3.19 · Empieza la conexión con Google Drive: redirige a la pantalla de permiso de Google. */
export const GET = route(async () => {
  const user = await requireAdmin();
  return NextResponse.redirect(await driveAuthorizeUrl(user.id));
});
