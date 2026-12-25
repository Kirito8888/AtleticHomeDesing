import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { ManualPlanForm } from "@/components/planning/manual-plan";
import { today, toIsoDay } from "@/lib/dates";
import { pageFichaPlan } from "@/lib/managed/page";

export const metadata = { title: "Plan nuevo para la ficha · Atlenza" };

/** v3.11 E4 · Crear a mano el plan de una ficha: nace como borrador y lo activa la entrenadora. */
export default async function NewFichaPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { f } = await pageFichaPlan(id);
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/coach/athletes/${id}`} className="inline-flex min-h-11 items-center underline underline-offset-2">← {f.alias}</Link>
      </p>
      <PageHeader title={`Plan nuevo para ${f.alias}`} description="Eliges semanas y días, y rellenas cada día. Es un borrador hasta que lo actives." />
      <div className="max-w-xl">
        <ManualPlanForm today={toIsoDay(today())} athleteId={id} />
      </div>
    </>
  );
}
