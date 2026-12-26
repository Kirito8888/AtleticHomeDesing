import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { grantHealthConsent, hasHealthConsent } from "@/lib/privacy/health-consent";
import { withdrawHealthConsent } from "@/lib/privacy/health-erase";
import { CONSENT_TEXT } from "@/lib/privacy/service";
import { auditContext } from "@/lib/security/audit";

/** v3.15 · Consentimiento de salud: estado · darlo (con la versión del texto que se ha leído) · retirarlo, que borra lo guardado. */
export const GET = route(async () => ({ granted: await hasHealthConsent((await requireUser()).id), version: CONSENT_TEXT.HEALTH.version }));

export const POST = route(async (req) => {
  const user = await requireUser();
  await parseBody(req, z.object({ accept: z.literal(true), version: z.literal(CONSENT_TEXT.HEALTH.version, { error: "El texto ha cambiado: recarga la página" }) }).strict());
  await grantHealthConsent(user.id, auditContext(req.headers));
  return { ok: true };
});

export const DELETE = route(async (req) => {
  const user = await requireUser();
  await parseBody(req, z.object({ confirm: z.literal("BORRAR") }).strict());
  await withdrawHealthConsent(user.id, auditContext(req.headers));
  return { ok: true };
});
