import "server-only";

import { type CurrentUser, resolveAthleteId } from "@/lib/auth/session";

import { ownedFicha } from "./portfolio";

/**
 * v3.11 E4 · De quién es el plan que toca una ruta de planificación: el propio (sin `athleteId`) o el de una **ficha sin cuenta**
 * de esa entrenadora. Una atleta CON cuenta nunca es un destino válido aquí, ni con permiso de planificar: a ella el plan le llega
 * como borrador y lo activa ella; en una ficha no hay quien acepte, así que confirma la entrenadora.
 *
 * @throws {ApiError} 404 si no es una ficha suya · 403 si está archivada o con el tratamiento limitado (art. 18).
 */
export async function planTarget(user: CurrentUser, athleteId: string | null | undefined, mode: "read" | "write" = "write"): Promise<string> {
  if (!athleteId || athleteId === user.id) return user.id;
  await ownedFicha(user, athleteId);
  return resolveAthleteId(user, athleteId, "PLANNING", mode);
}

/** Igual, leyendo `?athleteId=` de la petición. */
export const planTargetOf = (user: CurrentUser, req: { nextUrl: URL }, mode: "read" | "write" = "write") => planTarget(user, req.nextUrl.searchParams.get("athleteId"), mode);
