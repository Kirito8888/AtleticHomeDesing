import "server-only";

import { notFound, redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";

import { ownedFicha } from "./portfolio";

/** Ficha para una página: sin rol de entrenadora → «Hoy»; ajena o inexistente → 404. */
export async function pageFicha(id: string) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const f = await ownedFicha(user, id).catch((e) => {
    if (e instanceof ApiError) notFound();
    throw e;
  });
  return { user, f, restricted: Boolean(f.user.processingRestrictedAt), archived: Boolean(f.archivedAt) };
}

/** Igual, para páginas que escriben en el plan: limitada (art. 18) o archivada → de vuelta a la ficha. */
export async function pageFichaPlan(id: string) {
  const r = await pageFicha(id);
  if (r.restricted || r.archived) redirect(`/coach/athletes/${id}`);
  return r;
}
