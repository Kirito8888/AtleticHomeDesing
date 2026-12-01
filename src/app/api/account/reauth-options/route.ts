import { route } from "@/lib/api";
import { reauthOptions } from "@/lib/auth/passkey";
import { requireUser } from "@/lib/auth/session";

/** Reto de llave de acceso para volver a confirmar una operación sensible (cambiar el email). Solo POST. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return reauthOptions(user.id, new URL(req.url).origin);
});
