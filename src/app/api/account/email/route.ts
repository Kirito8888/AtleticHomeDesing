import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";

import { changeEmail } from "@/lib/account/service";
import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { auditContext } from "@/lib/security/audit";

/** Con 2FA, además de la contraseña: `code` (TOTP o recuperación) o `passkey` (reto de `/api/account/reauth-options`). */
export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(
    req,
    z.object({
      currentPassword: z.string().min(1).max(200),
      email: z.string().trim().toLowerCase().email("Email no válido"),
      code: z.string().trim().max(20).optional(),
      passkey: z.object({ challengeId: z.string().max(40), response: z.record(z.string(), z.unknown()) }).optional(),
    }),
  );
  await changeEmail(user.id, body.currentPassword, body.email, auditContext(req.headers), {
    code: body.code,
    passkey: body.passkey && { challengeId: body.passkey.challengeId, response: body.passkey.response as unknown as AuthenticationResponseJSON },
    origin: new URL(req.url).origin,
  });
  return { ok: true, signedOut: true };
});
