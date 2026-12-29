import { NextResponse } from "next/server";

import { checkDriveState, connectDrive, startDriveUpload } from "@/lib/admin/backup-drive";
import { ApiError, route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { env } from "@/lib/env";
import { auditContext } from "@/lib/security/audit";

/** v3.19 · Vuelta de Google: comprueba el `state` firmado, guarda la conexión y empieza la primera subida. */
export const GET = route(async (req) => {
  const user = await requireAdmin();
  const p = req.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(new URL(`/admin?drive=${q}#copias`, env().AUTH_URL ?? req.url));
  if (p.get("error")) return back("denied");
  const state = p.get("state") ?? "";
  if (!checkDriveState(state, user.id)) return back("expired");
  try {
    await connectDrive(user.id, p.get("code") ?? "", state, fetch, auditContext(req.headers));
  } catch (e) {
    if (e instanceof ApiError) return back(e.status === 400 ? "scope" : "failed");
    throw e;
  }
  startDriveUpload();
  return back("ok");
});
