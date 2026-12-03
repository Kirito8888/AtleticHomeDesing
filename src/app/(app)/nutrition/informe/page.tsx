import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pageUser } from "@/lib/auth/page";
import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { formatDate, formatInt } from "@/lib/format";
import { MICRO_SOURCE } from "@/lib/nutrition/micros";
import { STATUS_LABEL } from "@/lib/nutrition/nutrient-goals";
import { CORE_NUTRIENTS, formatNutrient, NUTRIENT_GROUPS } from "@/lib/nutrition/nutrients";
import { nutritionReport } from "@/lib/nutrition/report-service";

export const metadata = { title: "Informe de nutrición · Atlenza" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** v3.4 NC4 · Informe de nutrición de un rango (por defecto los últimos 7 días) e historial. Solo de la dueña, sin IA. */
export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await pageUser();
  const sp = await searchParams;
  const r = await nutritionReport(user.id, one(sp.from), one(sp.to));
  const end = toIsoDay(today());
  const back = (n: number) => `/nutrition/informe?from=${toIsoDay(addDays(dateOnly(end), -(n - 1)))}&to=${end}`;
  const shortcuts: Array<[string, string]> = [
    ["7 días", back(7)],
    ["30 días", back(30)],
    ["90 días", back(90)],
    ["Este año", `/nutrition/informe?from=${end.slice(0, 4)}-01-01&to=${end}`],
  ];
  const shown = r.rows.filter((x) => x.avg != null || CORE_NUTRIENTS.includes(x.key));
  const noData = r.rows.filter((x) => x.avg == null && !CORE_NUTRIENTS.includes(x.key));
  const range = `${formatDate(r.from, { day: "numeric", month: "short", year: "numeric" })} – ${formatDate(r.to, { day: "numeric", month: "short", year: "numeric" })}`;
  return (
    <>
      <PageHeader title="Informe de nutrición" description="Media diaria de los días con algo anotado frente a tus objetivos. Los días sin registro no cuentan en la media y se nombran. Orientativo: no sustituye a tu médica o nutricionista." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Periodo</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <form method="get" action="/nutrition/informe" className="grid gap-3" data-testid="range-form">
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1" htmlFor="rep-from">
                  Desde
                  <Input id="rep-from" type="date" name="from" defaultValue={r.from} max={end} />
                </label>
                <label className="grid gap-1" htmlFor="rep-to">
                  Hasta
                  <Input id="rep-to" type="date" name="to" defaultValue={r.to} max={end} />
                </label>
              </div>
              <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
                Ver periodo
              </button>
            </form>
            <nav aria-label="Periodos rápidos" className="flex flex-wrap gap-2">
              {shortcuts.map(([label, href]) => (
                <Link key={label} href={href} className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm">
                  {label}
                </Link>
              ))}
            </nav>
            <a href={`/api/nutrition/informe/pdf?from=${r.from}&to=${r.to}`} download data-testid="report-pdf" className="inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm">
              Descargar PDF para una profesional
            </a>
            {r.clipped ? <p className="text-xs text-muted-foreground">El periodo era demasiado largo: se muestran los últimos 3660 días.</p> : null}
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">{range}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <p data-testid="report-days">
              Días con registro: <strong>{r.logged.length} de {r.days}</strong>
            </p>
            {r.missing.length ? (
              <div data-testid="report-missing">
                <p className="text-muted-foreground">Sin registro (no cuentan en la media): {r.missing.length <= 14 ? r.missingRanges.join(" · ") : `${r.missing.length} días`}.</p>
                {r.missing.length > 14 ? (
                  <details className="rounded-md border px-3">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm">Ver los {r.missingRanges.length} tramos</summary>
                    <p className="pb-3 text-xs text-muted-foreground">{r.missingRanges.join(" · ")}</p>
                  </details>
                ) : null}
              </div>
            ) : (
              <p className="text-muted-foreground">Todos los días del periodo tienen algo anotado.</p>
            )}
            {r.avg ? (
              <p data-testid="report-macros">
                Media diaria: <strong>{formatInt(r.avg.kcal)} kcal</strong> · proteínas {formatNutrient(r.avg.proteinG, "g")} · hidratos {formatNutrient(r.avg.carbsG, "g")} · grasas {formatNutrient(r.avg.fatG, "g")}
              </p>
            ) : (
              <p className="text-muted-foreground">No hay nada anotado en este periodo.</p>
            )}
          </CardContent>
        </Card>

        {r.avg ? (
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Nutrientes frente a tus objetivos</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 px-4 text-sm">
              <p className="text-xs text-muted-foreground">
                Referencia: {MICRO_SOURCE}{r.sex ? "" : "; sin sexo en el perfil se usa la de mujer adulta"}. Lo que no trae ninguna toma sale como «sin datos», nunca como 0. <Link href="/nutrition/micros" className="underline underline-offset-2">Cambiar objetivos</Link>
              </p>
              {NUTRIENT_GROUPS.map((g) => {
                const rows = shown.filter((x) => x.group === g.id);
                if (!rows.length) return null;
                return (
                  <section key={g.id} className="grid gap-3" aria-label={g.label}>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h3>
                    {rows.map((x) => (
                      <div key={x.key} className="grid gap-0.5" data-testid={`rep-${x.key}`}>
                        <div className="flex justify-between gap-2">
                          <span>{x.label}</span>
                          {x.avg == null ? <span className="text-muted-foreground">sin datos</span> : <span className="font-semibold tabular-nums">{formatNutrient(x.avg, x.unit)}</span>}
                        </div>
                        {x.min != null || x.max != null ? (
                          <p className="text-xs text-muted-foreground">
                            Objetivo: {[x.min != null ? `mín. ${formatNutrient(x.min, x.unit)}` : null, x.max != null ? `máx. ${formatNutrient(x.max, x.unit)}` : null].filter(Boolean).join(" · ")}
                            {x.source === "own" ? " (propio)" : ""}
                            {x.status !== "none" ? <strong data-testid={`rep-status-${x.key}`}> · {STATUS_LABEL[x.status]}</strong> : null}
                          </p>
                        ) : null}
                        {x.avg != null && x.coverage < 60 ? <p className="text-xs text-muted-foreground">Solo el {x.coverage} % de lo anotado trae este dato: la media se queda corta.</p> : null}
                      </div>
                    ))}
                  </section>
                );
              })}
              {noData.length ? (
                <details data-testid="rep-missing-nutrients" className="rounded-md border px-3">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm">Sin datos en este periodo ({noData.length})</summary>
                  <p className="pb-3 text-xs text-muted-foreground">{noData.map((x) => x.label).join(" · ")}.</p>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">{r.table.by === "day" ? "Día a día" : "Mes a mes"}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left" data-testid="report-table">
                <caption className="pb-2 text-left text-xs text-muted-foreground">
                  {r.table.by === "day" ? "Energía y macros de cada día del periodo; «sin registro» = nada anotado." : "Media de los días con registro de cada mes."}
                </caption>
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th scope="col" className="py-1 pr-2 font-medium">{r.table.by === "day" ? "Día" : "Mes"}</th>
                    <th scope="col" className="py-1 pr-2 text-right font-medium">kcal</th>
                    <th scope="col" className="py-1 pr-2 text-right font-medium">P</th>
                    <th scope="col" className="py-1 pr-2 text-right font-medium">H</th>
                    <th scope="col" className="py-1 text-right font-medium">G</th>
                  </tr>
                </thead>
                <tbody>
                  {r.table.periods.map((p) => (
                    <tr key={p.key} className="border-b last:border-b-0">
                      <th scope="row" className="py-1.5 pr-2 font-normal">
                        {p.label}
                        {r.table.by === "month" ? <span className="block text-xs text-muted-foreground">{p.logged} de {p.days} días</span> : null}
                      </th>
                      {p.avg ? (
                        <>
                          <td className="py-1.5 pr-2 text-right tabular-nums">{formatInt(p.avg.kcal)}</td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">{formatInt(p.avg.proteinG)}</td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">{formatInt(p.avg.carbsG)}</td>
                          <td className="py-1.5 text-right tabular-nums">{formatInt(p.avg.fatG)}</td>
                        </>
                      ) : (
                        <td colSpan={4} className="py-1.5 text-right text-muted-foreground">sin registro</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
