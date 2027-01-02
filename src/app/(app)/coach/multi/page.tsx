import Link from "next/link";
import { redirect } from "next/navigation";

import { MultiPlan } from "@/components/coach/multi-plan";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { multiPlanOverview } from "@/lib/coach/multi-plan";
import { defaultMultiStart } from "@/lib/coach/multi-start";
import { toIsoDay, today } from "@/lib/dates";

export const metadata = { title: "Planificar varios atletas · Atlenza" };

/** v2.0 B · Copiar una semana tipo o un plan propio a varios atletas, con simulación «qué pasa si». */
export default async function MultiPlanPage({ searchParams }: { searchParams: Promise<{ athlete?: string | string[] }> }) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const { athlete } = await searchParams;
  const o = await multiPlanOverview(user);
  return (
    <>
      <PageHeader title="Planificar varios atletas" description="Copia una semana tipo o un plan propio como borrador. Nada se activa sin que la atleta lo acepte; en una ficha sin cuenta lo activas tú." />
      <p className="mb-3 text-sm">
        <Link href="/coach" className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← Mis atletas
        </Link>
      </p>
      <MultiPlan athletes={o.athletes} templates={o.templates} plans={o.plans} preselected={typeof athlete === "string" ? athlete : undefined} defaultStart={defaultMultiStart(toIsoDay(today()))} />
    </>
  );
}
