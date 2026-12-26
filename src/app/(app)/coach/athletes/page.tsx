import Link from "next/link";
import { redirect } from "next/navigation";

import { AthleteList } from "@/components/coach/athlete-list";
import { CoachPanel } from "@/components/coach/coach-panel";
import { FichaRetention } from "@/components/coach/ficha-retention";
import { NewAthlete } from "@/components/coach/new-athlete";
import { PrefNumber } from "@/components/coach/pref-number";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { coachPanel } from "@/lib/coach/panel-service";
import { portfolio } from "@/lib/managed/portfolio";
import { getPrefs } from "@/lib/rules/prefs-service";

export const metadata = { title: "Mis atletas · Atlenza" };

/** Cartera de la entrenadora: atletas con y sin cuenta en una sola lista. */
export default async function AthletesPage() {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const [rows, prefs] = await Promise.all([portfolio(user), getPrefs(user.id)]);
  const panel = rows.some((r) => !r.archived) ? await coachPanel(rows, prefs.fichaNoLogDays) : null;
  const groups = [...new Set(rows.map((r) => r.group).filter((g): g is string => Boolean(g)))];
  return (
    <>
      <PageHeader title="Mis atletas" description="Las que llevas, con o sin cuenta. Toca una para ver su ficha." />
      <div className="mb-4 flex flex-wrap gap-2">
        <NewAthlete groups={groups} />
        {rows.some((r) => r.kind === "ficha") ? (
          <Link href="/coach/cuotas" prefetch={false} data-testid="fees-link" className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
            Cuotas
          </Link>
        ) : null}
      </div>
      {panel ? <CoachPanel panel={panel} /> : null}
      <AthleteList rows={rows} />
      {rows.some((r) => r.kind === "ficha") ? (
        <div className="mt-4">
          <PrefNumber
            pref="fichaNoLogDays"
            value={prefs.fichaNoLogDays}
            max={365}
            title="Aviso de fichas sin registro"
            label="Avisarme tras (días) sin anotar nada"
            help="Vacío = sin aviso. Cuenta la última sesión marcada (hecha o no), marca o test de cada ficha."
            submit="Guardar días"
            testId="nolog-config"
          />
        </div>
      ) : null}
      {rows.some((r) => r.kind === "ficha") ? <FichaRetention months={prefs.fichaRetentionMonths} due={rows.filter((r) => r.retentionDue).map((r) => ({ id: r.id, name: r.name }))} /> : null}
    </>
  );
}
