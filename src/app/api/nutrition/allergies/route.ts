import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { allergyInputSchema, deleteAllergyProfile, getAllergyProfile, saveAllergyProfile } from "@/lib/nutrition/allergy-service";
import { auditContext } from "@/lib/security/audit";

// Solo la dueña. Salud (art. 9) cifrada: nunca a la IA, el informe ni el `.ics`; la profesional solo con `COACH_ALLERGIES`.
export const GET = route(async () => {
  const user = await requireUser();
  return getAllergyProfile(user.id);
});

export const PUT = route(async (req) => {
  const user = await requireUser();
  await saveAllergyProfile(user.id, await parseBody(req, allergyInputSchema), auditContext(req.headers));
  return getAllergyProfile(user.id);
});

export const DELETE = route(async (req) => {
  const user = await requireUser();
  await deleteAllergyProfile(user.id, auditContext(req.headers));
  return { ok: true };
});
