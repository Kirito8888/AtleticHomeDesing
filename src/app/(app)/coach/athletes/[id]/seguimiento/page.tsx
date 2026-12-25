import Link from "next/link";
import { redirect } from "next/navigation";

import { PmcCharts } from "@/components/charts/lazy";
import { DeleteResult, MarkForm, PendingSessions, SessionHistory, TestForm } from "@/components/coach/ficha-tracking";
import { Stat } from "@/components/stat";
import { formatDate, formatNum, SESSION_TYPE_LABEL } from "@/lib/format";
import { pageFicha } from "@/lib/managed/page";
import { daysBetween, formatMarkTime, PENDING_DAYS } from "@/lib/managed/tracking";
import { fichaTracking } from "@/lib/managed/tracking-service";
import { TEST_CATALOG } from "@/lib/training/physical-tests";

export const metadata = { title: "Seguimiento de la atleta · Atlenza" };

const h2 = "text-base font-semibold";

/** v3.12 E6 · Seguimiento de una atleta sin cuenta: sesiones, cumplimiento, carga, marcas y tests. Solo su entrenadora. */
export default async function FichaTrackingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { f, restricted, archived } = await pageFicha(id);
  if (restricted) redirect(`/coach/athletes/${id}`); // art. 18
  const t = await fichaTracking(id);
  const rows = t.sessions.map((s) => ({ id: s.id, date: s.date, title: s.title || SESSION_TYPE_LABEL[s.type], status: s.status, rpe: s.sessionRpe, durationMin: s.durationSec ? Math.round(s.durationSec / 60) : null, note: s.notes }));
  const pending = rows.filter((r) => r.status === "PLANNED" && daysBetween(r.date, t.todayIso) <= PENDING_DAYS);
  const noLoad = rows.filter((r) => r.status === "COMPLETED" && (r.rpe == null || r.durationMin == null)).length;
  const c = t.compliance;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/coach/athletes/${id}`} className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← {f.alias}
        </Link>
      </p>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Seguimiento de {f.alias}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{archived ? "Ficha archivada: solo lectura." : "Lo que anotas tú: la atleta no tiene cuenta."}</p>
      {archived ? null : <PendingSessions fichaId={id} rows={pending} />}

      <div className="grid gap-6">
        <section aria-labelledby="t-comp" data-testid="track-compliance" className="grid gap-2">
          <h2 id="t-comp" className={h2}>Cumplimiento (4 semanas){c.total.pct != null ? `: ${c.total.pct} %` : ""}</h2>
          {c.weeks.length ? (
            <div className="overflow-x-auto rounded-md border" tabIndex={0} role="region" aria-label="Cumplimiento por semana">
              <table className="w-full text-sm tabular-nums">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-1.5 text-left font-normal">Semana del</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-normal">Hechas</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-normal">No</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-normal">Sin anotar</th>
                    <th scope="col" className="px-3 py-1.5 text-right font-normal">%</th>
                  </tr>
                </thead>
                <tbody>
                  {c.weeks.map((w) => (
                    <tr key={w.week} className="border-t">
                      <td className="px-3 py-1.5">{formatDate(w.start)}</td>
                      <td className="px-2 py-1.5 text-right">{w.done}</td>
                      <td className="px-2 py-1.5 text-right">{w.skipped}</td>
                      <td className="px-2 py-1.5 text-right">{w.missed}</td>
                      <td className="px-3 py-1.5 text-right">{w.pct ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">{c.weeks.length ? "«Sin anotar» cuenta como no hecha hasta que la marques." : "Sin sesiones en estas semanas."}</p>
        </section>

        <section aria-labelledby="t-load" data-testid="track-load" className="grid gap-2">
          <h2 id="t-load" className={h2}>Carga (PMC)</h2>
          {t.load.current ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Fitness" value={formatNum(t.load.current.ctl)} />
                <Stat label="Fatiga" value={formatNum(t.load.current.atl)} />
                <Stat label="Forma" value={formatNum(t.load.current.tsb)} />
              </div>
              <details className="rounded-lg border px-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Ver la gráfica (90 días)</summary>
                <div className="pb-3">
                  <PmcCharts data={t.load.series} loadOnly />
                </div>
              </details>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Aún sin carga: sale del RPE y la duración de las sesiones hechas.</p>
          )}
          {noLoad ? <p role="status" className="text-xs text-muted-foreground">{noLoad} {noLoad === 1 ? "sesión hecha" : "sesiones hechas"} sin RPE o sin duración: su carga puede faltar.</p> : null}
        </section>

        <section aria-labelledby="t-marks" data-testid="track-marks" className="grid gap-2">
          <h2 id="t-marks" className={h2}>Marcas</h2>
          {t.marks.length ? (
            t.marks.map((g) => (
              <details key={g.key} className="rounded-lg border px-3 text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
                  <span className="font-medium">{g.label}</span>
                  <span className="tabular-nums">{g.best.lowerIsBetter ? formatMarkTime(g.best.value) : `${formatNum(g.best.value, 2)} m`}</span>
                </summary>
                <ul className="divide-y pb-2">
                  {g.rows.map((m) => {
                    const val = m.lowerIsBetter ? formatMarkTime(m.value) : `${formatNum(m.value, 2)} m`;
                    return (
                      <li key={m.id} className="flex min-h-11 items-center justify-between gap-2">
                        <span className="tabular-nums">
                          {val}
                          {m.id === g.best.id ? " · mejor" : ""} <span className="text-xs text-muted-foreground">{formatDate(m.date, { day: "numeric", month: "short", year: "2-digit" })}{m.competition ? " · competición" : ""}{m.fromSession ? " · de una sesión" : ""}</span>
                        </span>
                        {archived || m.fromSession ? null : <DeleteResult url={`/api/coach/athletes/${id}/marks/${m.id}`} label={`${g.label} ${val}`} />}
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">Sin marcas anotadas.</p>
          )}
          {archived ? null : (
            <details className="rounded-lg border px-3" data-testid="track-add-mark">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Añadir una marca</summary>
              <div className="pb-3">
                <MarkForm fichaId={id} today={t.todayIso} />
              </div>
            </details>
          )}
        </section>

        <section aria-labelledby="t-tests" data-testid="track-tests" className="grid gap-2">
          <h2 id="t-tests" className={h2}>Tests de rendimiento</h2>
          {t.tests.length ? (
            <ul className="divide-y rounded-lg border px-3 text-sm">
              {t.tests.map((x) => (
                <li key={x.testKey} className="flex min-h-14 items-center justify-between gap-2 py-1">
                  <span className="min-w-0">
                    <span className="block">{x.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      Último {formatNum(x.last.value, 2)} {x.unit} ({formatDate(x.last.date)}) · mejor {formatNum(x.best.value, 2)}
                      {x.changePct != null ? ` · ${x.changePct > 0 ? "mejora" : x.changePct < 0 ? "empeora" : "igual"}${x.changePct ? ` ${formatNum(Math.abs(x.changePct))} %` : ""}` : ""}
                    </span>
                  </span>
                  {archived ? null : <DeleteResult url={`/api/coach/athletes/${id}/tests/${x.last.id}`} label={`el último ${x.name}`} />}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Sin tests anotados.</p>
          )}
          {archived ? null : (
            <details className="rounded-lg border px-3" data-testid="track-add-test">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Añadir un test</summary>
              <div className="pb-3">
                <TestForm fichaId={id} today={t.todayIso} catalog={Object.entries(TEST_CATALOG).map(([key, c]) => ({ key, name: c.name, unit: c.unit }))} />
              </div>
            </details>
          )}
        </section>

        <section aria-labelledby="t-sess" data-testid="track-sessions" className="grid gap-2">
          <h2 id="t-sess" className={h2}>Últimas 5 semanas</h2>
          <SessionHistory fichaId={id} rows={rows} readOnly={archived} />
        </section>
      </div>
    </>
  );
}
