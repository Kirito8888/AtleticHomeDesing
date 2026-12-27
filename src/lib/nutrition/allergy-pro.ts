import "server-only";

import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { allergiesConsented } from "@/lib/coach/allergy-consent";
import { dataKeyConfigured } from "@/lib/security/data-key";
import { parseStored } from "@/lib/nutrition/allergy-service";
import { resolveNutritionClient } from "@/lib/nutrition/pro-view";
import { prisma } from "@/lib/prisma";

/** v3.6 NC14 · Lo que ve la profesional de las alergias de la clienta (aparte del servicio de la dueña: este importa la sesión). */

/**
 * Lo que ve la profesional: la lista de la clienta solo con acceso a su nutrición **y** el consentimiento de alergias.
 * Sin el consentimiento → `{ shared: false }` (sin decir si hay lista).
 */
export async function proAllergies(user: CurrentUser, clientId: string) {
  const id = await resolveNutritionClient(user, clientId);
  if (!(await allergiesConsented([id])).has(id)) return { shared: false as const };
  const row = dataKeyConfigured() ? await prisma.allergyProfile.findUnique({ where: { userId: id }, select: { data: true } }) : null;
  return { shared: true as const, ...parseStored(row?.data) };
}

export function assertShared(a: { shared: boolean }) {
  if (!a.shared) throw new ApiError(403, "Esta persona no comparte sus alergias contigo");
}
