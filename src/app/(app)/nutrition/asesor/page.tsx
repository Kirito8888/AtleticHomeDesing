import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { AdvisorAi } from "@/components/nutrition/advisor-ai";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatDate, formatInt } from "@/lib/format";
import { advisorView, trendsView } from "@/lib/nutrition/advisor-service";
import { METRIC_LABEL, METRICS } from "@/lib/nutrition/trends";

export const metadata = { title: "Asesor de nutrición · Atlenza" };

const cell = (v: number | null) => (v == null ? "sin datos" : formatInt(v));

/** NC11 · Consejos por reglas (7 días) y tendencia de 4 semanas; la IA local solo redacta sobre agregados, a petición. Solo la dueña. */
export default async function AdvisorPage() {
  const user = await pageUser();
  const [{ tips, report }, { weeks, direction }] = await Promise.all([advisorView(user.id), trendsView(user.id)]);
  const dir = METRICS.map((m) => `${METRIC_LABEL[m]}: ${direction[m]}`).join(" · ");
  return (
    <>
      <PageHeader title="Asesor de nutrición" description="Consejos breves salidos de reglas fijas sobre lo que anotaste. La IA local, si la activas, solo redacta sobre medias de dieta. Orientativo: no sustituye a tu médica o nutricionista." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Consejos de los últimos 7 días</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {formatDate(report.from, { day: "numeric", month: "short" })} – {formatDate(report.to, { day: "numeric", month: "short" })} · días con registro: {report.logged.length} de {report.days}
            </p>
            <ul className="grid gap-3" data-testid="advisor-tips">
              {tips.map((t) => (
                <li key={t.id} className="grid gap-1 rounded-md border p-3" data-testid={`tip-${t.id}`}>
                  <p>
                    <strong>{t.level === "warn" ? "Atención: " : ""}</strong>
                    {t.text}
                  </p>
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted-foreground">Por qué</summary>
                    <p className="pb-2 text-xs text-muted-foreground">{t.why}</p>
                  </details>
                  {t.href ? (
                    <Link href={t.href} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">
                      Ver más
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
            <AdvisorAi kind="tips" />
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Tendencia de 4 semanas</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <p data-testid="trend-summary" className="text-muted-foreground">
              {dir}.
            </p>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla de tendencia de 4 semanas">
              <table className="w-full text-left text-xs" data-testid="trend-table">
                <caption className="pb-2 text-left text-xs text-muted-foreground">Media diaria por semana (solo días con registro; «sin datos» = semana sin nada anotado, nunca 0)</caption>
                <thead>
                  <tr>
                    <th scope="col" className="py-1 pr-2">Semana</th>
                    <th scope="col" className="pr-2">Días</th>
                    {METRICS.map((m) => (
                      <th key={m} scope="col" className="pr-2">{METRIC_LABEL[m]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((w) => (
                    <tr key={w.from} className="border-t">
                      <th scope="row" className="py-1 pr-2 font-normal">{formatDate(w.from, { day: "numeric", month: "numeric" })}–{formatDate(w.to, { day: "numeric", month: "numeric" })}</th>
                      <td className="pr-2">{w.logged}</td>
                      {METRICS.map((m) => (
                        <td key={m} className="pr-2 tabular-nums">{cell(w[m])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <AdvisorAi kind="trends" />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
