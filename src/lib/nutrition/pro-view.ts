import "server-only";

import { ApiError } from "@/lib/api";
import { type CurrentUser, readableScopes } from "@/lib/auth/session";
import { toIsoDay, today } from "@/lib/dates";
import { madridTimeOf } from "@/lib/nutrition/entry-time";
import { nutritionReport } from "@/lib/nutrition/report-service";
import { getDay } from "@/lib/nutrition/service";
import { prisma } from "@/lib/prisma";

/**
 * v3.6 NC12 · Lo que ve una profesional (entrenadora, nutricionista o staff de un club) de la nutrición de una clienta
 * con el ámbito `NUTRITION` y el consentimiento `COACH_NUTRITION`: diario, objetivos e informe. **Solo lectura y lista
 * blanca cerrada:** nunca peso, ISAK, ciclo, biometría, ayuno, recurrentes, energía calculada con datos de salud, «lo que
 * queda», disponibilidad energética, glucosa ni sueño. Sin vínculo (o de otro club, o con el tratamiento limitado) → 404;
 * con vínculo pero sin el ámbito o sin consentimiento → 403.
 */
export async function resolveNutritionClient(user: CurrentUser, athleteId: string): Promise<string> {
  if ((user.role !== "COACH" && user.role !== "ADMIN") || !athleteId || athleteId === user.id) throw new ApiError(404, "No encontrado");
  const scopes = (await readableScopes(user, [athleteId])).get(athleteId);
  if (!scopes) throw new ApiError(404, "No encontrado");
  if (!scopes.has("NUTRITION")) throw new ApiError(403, "Esta persona no te ha dado acceso a su nutrición");
  return athleteId;
}

/** Clientas cuya nutrición puede leer (vínculo 1:1 o club, con ámbito y consentimiento). Nunca fichas gestionadas. */
export async function nutritionClients(user: CurrentUser) {
  if (user.role !== "COACH" && user.role !== "ADMIN") return [];
  const [links, members] = await Promise.all([
    prisma.coachAthlete.findMany({ where: { coachId: user.id, status: "ACTIVE", scopes: { has: "NUTRITION" } }, select: { athleteId: true } }),
    prisma.orgMember.findMany({
      where: { role: "ATHLETE", status: "ACTIVE", scopes: { has: "NUTRITION" }, org: { members: { some: { userId: user.id, role: { in: ["ADMIN", "COACH"] }, status: "ACTIVE" } } } },
      select: { userId: true },
    }),
  ]);
  const ids = [...new Set([...links.map((l) => l.athleteId), ...members.map((m) => m.userId)])].filter((id) => id !== user.id);
  const scopes = await readableScopes(user, ids);
  const ok = ids.filter((id) => scopes.get(id)?.has("NUTRITION"));
  if (!ok.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ok } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
  return users.map((u) => ({ id: u.id, name: u.name ?? u.email }));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Diario de un día para la profesional (tomas, totales, azúcar/fibra y objetivo solo si no deriva de datos privados). */
export async function proNutritionDay(user: CurrentUser, athleteId: string, day: string) {
  const id = await resolveNutritionClient(user, athleteId);
  const d = await getDay(id, day, { viewer: "pro" });
  return {
    date: d.date,
    entries: d.entries.map((e) => ({
      id: e.id,
      meal: e.mealType,
      time: e.eatenAt ? madridTimeOf(e.eatenAt) : null,
      name: e.foodProduct?.name ?? e.customName ?? "Alimento",
      brand: e.foodProduct?.brand ?? null,
      grams: Math.round(e.quantityG),
      kcal: Math.round(e.kcal),
      proteinG: r1(e.proteinG),
      carbsG: r1(e.carbsG),
      fatG: r1(e.fatG),
    })),
    totals: d.totals,
    extra: d.extra,
    goal: d.goal ? { kcal: d.goal.kcal, proteinG: d.goal.proteinG, carbsG: d.goal.carbsG, fatG: d.goal.fatG } : null,
    goalHidden: d.goalHidden,
    goalLabel: d.goal ? d.target.label : null,
  };
}

/** Informe (NC4) de un rango para la profesional: medias, objetivos por nutriente y días sin registro. */
export async function proNutritionReport(user: CurrentUser, athleteId: string, from?: string, to?: string) {
  const id = await resolveNutritionClient(user, athleteId);
  const r = await nutritionReport(id, from, to);
  return { from: r.from, to: r.to, days: r.days, logged: r.logged, missing: r.missing, missingRanges: r.missingRanges, entries: r.entries, avg: r.avg, rows: r.rows, table: r.table, clipped: r.clipped };
}

/** Nombre visible de la clienta (tras comprobar el acceso). */
export async function proClientName(user: CurrentUser, athleteId: string) {
  const id = await resolveNutritionClient(user, athleteId);
  const u = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true } });
  return u?.name ?? u?.email ?? "Clienta";
}

export const isoDayOr = (raw: string | null | undefined) => (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : toIsoDay(today()));
