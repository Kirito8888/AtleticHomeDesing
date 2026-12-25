import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { updateFicha } from "@/lib/managed/portfolio";
import { deleteFicha } from "@/lib/managed/privacy-service";
import { auditContext } from "@/lib/security/audit";

type Ctx = { params: Promise<{ id: string }> };

/** Edita o archiva una ficha propia. Otra entrenadora → 404. */
export const PATCH = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  await updateFicha(user, id, await req.json().catch(() => null));
  return { ok: true };
});

/** Borra la ficha entera (art. 17): `{ confirm }` = el alias exacto. No va a la papelera. Otra entrenadora → 404. */
export const DELETE = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { confirm } = await parseBody(req, z.object({ confirm: z.string().max(200) }).strict());
  await deleteFicha(user, id, confirm, auditContext(req.headers));
  return { ok: true };
});
