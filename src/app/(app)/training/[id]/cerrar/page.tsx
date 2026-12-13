import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { PainFollowUpToggle } from "@/components/training/pain-followup-toggle";
import { SessionClose } from "@/components/training/session-close";
import { pageUser } from "@/lib/auth/page";
import { getPrefs } from "@/lib/rules/prefs-service";
import { dataKeyConfigured } from "@/lib/security/data-key";
import { closeView } from "@/lib/training/close-view";

export const metadata = { title: "Cerrar sesión · Atlenza" };

/** v3.8 AT6 · Cierre rápido: sRPE, RIR del plan, lanzamientos por tipo, vídeo y dolor durante. Solo la dueña. */
export default async function CloseSessionPage({ params }: PageProps<"/training/[id]/cerrar">) {
  const user = await pageUser();
  const { id } = await params;
  const v = await closeView(user.id, id);
  if (!v) notFound();
  const done = v.status === "COMPLETED";
  const prefs = await getPrefs(user.id);
  return (
    <>
      <PageHeader title={done ? "Anotar el dolor" : "Cerrar sesión"} description="Todo viene precargado del plan: toca solo lo que cambió. El dolor se guarda cifrado como dato de salud y nunca lo ve la IA, el informe ni el calendario." />
      {!dataKeyConfigured() ? (
        <p role="alert" className="text-sm">El servidor no tiene clave de cifrado (DATA_ENCRYPTION_KEY): no se puede guardar el dolor.</p>
      ) : null}
      {!v.supported ? (
        <p className="text-sm">
          Este tipo de sesión no se cierra aquí.{" "}
          <Link href={`/training/${v.id}/edit`} className="font-medium underline underline-offset-2">Abrir el formulario completo</Link>
        </p>
      ) : (
        <SessionClose sessionId={v.id} initial={v.initial} bodyWeightKg={v.bodyWeightKg} exerciseNames={v.exerciseNames} zones={v.zones} alreadyDone={done} />
      )}
      <div className="mt-4"><PainFollowUpToggle initial={prefs.painFollowUp} /></div>
      <p className="mt-4 text-sm">
        <Link href={`/training/${v.id}/edit`} className="underline underline-offset-2">¿Necesitas más detalle? Formulario completo</Link>
      </p>
    </>
  );
}
