import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { PainSheet } from "@/components/training/pain-sheet";
import { pageUser } from "@/lib/auth/page";
import { prisma } from "@/lib/prisma";
import { listZones } from "@/lib/recovery/morning-service";
import { MOMENT_LABEL, momentFromSlug } from "@/lib/recovery/session-pain";
import { painForSession } from "@/lib/recovery/session-pain-service";
import { notFromStrava } from "@/lib/strava/policy";

export const metadata = { title: "Dolor tras la sesión · Atlenza" };

/** v3.8 AT6 · Hoja de 1 toque para anotar el dolor «a la hora» o «al día siguiente» (la abre el aviso). Solo la dueña. */
export default async function PainPage({ params, searchParams }: PageProps<"/training/[id]/dolor">) {
  const user = await pageUser();
  const { id } = await params;
  const q = await searchParams;
  const moment = momentFromSlug(typeof q.m === "string" ? q.m : null) ?? "HOUR";
  const s = await prisma.trainingSession.findFirst({ where: { id, userId: user.id, status: "COMPLETED", ...notFromStrava }, select: { id: true, title: true } });
  if (!s) notFound();
  const [zones, view] = await Promise.all([listZones(user.id), painForSession(user.id, id)]);
  return (
    <>
      <PageHeader title={`Dolor ${MOMENT_LABEL[moment].toLowerCase()}`} description={`${s.title ?? "Tu sesión"}: un toque por zona. Sin tocar = sin dato. Se guarda cifrado.`} />
      <PainSheet sessionId={s.id} moment={moment} zones={zones.filter((z) => !z.archived)} existing={view[moment] ?? {}} during={view.DURING ?? null} />
    </>
  );
}
