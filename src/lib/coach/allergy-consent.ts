import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * v3.6 NC14 · Consentimiento aparte para que la profesional vea las alergias e intolerancias de la clienta (salud, art. 9).
 * Va además del ámbito `NUTRITION` + `COACH_NUTRITION`: sin los tres, nada.
 */
export const COACH_ALLERGIES = "COACH_ALLERGIES" as const;

/** Usuarias (de las pedidas) cuyo último consentimiento `COACH_ALLERGIES` está concedido. */
export async function allergiesConsented(userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await prisma.consent.findMany({
    where: { userId: { in: userIds }, purpose: COACH_ALLERGIES },
    orderBy: { createdAt: "desc" },
    distinct: ["userId"],
    select: { userId: true, granted: true },
  });
  return new Set(rows.filter((r) => r.granted).map((r) => r.userId));
}
