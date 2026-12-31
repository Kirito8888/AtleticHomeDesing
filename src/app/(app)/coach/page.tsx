import Link from "next/link";

import { BulkComment } from "@/components/coach/bulk-comment";
import { PageHeader } from "@/components/page-header";
import { compareAthletes } from "@/lib/coach/compare";
import { coachOverview } from "@/lib/coach/overview";
import { MANAGED_SCOPES } from "@/lib/managed/rules";
import { nutritionClients } from "@/lib/nutrition/pro-view";
import { addDays, toIsoDay } from "@/lib/dates";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatDate, formatNum, SESSION_TYPE_LABEL } from "@/lib/format";

export const metadata = { title: "Mis atletas · Atlenza" };

/** Vista de entrenador/a: sesiones recientes y próximas de cada atleta que le ha dado permiso de sesiones. */
export default async function CoachPage() {
  const user = await pageUser();
  const [{ links, sessions, counts, now, fichas, fichaSessions, fichaMarks }, nutrition] = await Promise.all([coachOverview(user), nutritionClients(user)]);
  const nComments = new Map(counts.map((c) => [c.sessionId, c._count._all]));
  const todayIso = toIsoDay(now);
  const compareRows = (list: typeof sessions, id: string) =>
    list.filter((s) => s.userId === id).map((s) => ({ date: toIsoDay(s.date), status: s.status, sessionRpe: s.sessionRpe, durationSec: s.durationSec, bestMarkM: s.technical?.bestMarkM ?? null }));
  // Comparativa (cada dato solo con su permiso: carga y marcas con LOAD, cumplimiento con SESSIONS); las fichas sin cuenta, al lado
  const isFicha = new Set(fichas.map((f) => f.userId));
  const table = compareAthletes(
    [
      ...links.map((l) => ({ id: l.athleteId, name: l.athlete.name ?? l.athlete.email, scopes: l.scopes as string[], sessions: compareRows(sessions, l.athleteId) })),
      ...fichas.map((f) => ({ id: f.userId, name: f.alias, scopes: MANAGED_SCOPES as string[], sessions: compareRows(fichaSessions, f.userId), marks: fichaMarks.filter((m) => m.userId === f.userId).map((m) => ({ date: toIsoDay(m.achievedOn), markM: m.value })) })),
    ],
    todayIso,
  );
  const recentDone = sessions.filter((s) => s.status === "COMPLETED" && s.date >= addDays(now, -14)).slice(0, 40);
  const nameOf = new Map(links.map((l) => [l.athleteId, l.athlete.name ?? l.athlete.email]));

  return (
    <>
      <PageHeader title="Mis atletas" description="Últimas 2 semanas y la próxima. Toca una sesión para comentarla." />
      {table.length > 1 || table.some((r) => r.load7 != null) ? (
        <div className="mb-4 hidden overflow-x-auto rounded-md border md:block">
          <table className="w-full text-sm tabular-nums" aria-label="Comparativa de atletas">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 text-left font-normal">Atleta</th>
                <th className="px-3 py-1.5 text-right font-normal">Carga 7 días</th>
                <th className="px-3 py-1.5 text-right font-normal">Cumplimiento 14 días</th>
                <th className="px-3 py-1.5 text-right font-normal">Mejor marca 30 días</th>
              </tr>
            </thead>
            <tbody>
              {table.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-1.5">
                    {isFicha.has(r.id) ? (
                      <Link href={`/coach/athletes/${r.id}/seguimiento`} className="inline-flex min-h-11 items-center gap-2 underline underline-offset-2">
                        {r.name} <span className="text-xs text-muted-foreground">sin cuenta</span>
                      </Link>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right">{r.load7 ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right">{r.compliancePct != null ? `${r.compliancePct} %` : "—"}</td>
                  <td className="px-3 py-1.5 text-right">{r.best30 != null ? `${formatNum(r.best30, 2)} m` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 pb-2 text-xs text-muted-foreground">«—»: sin datos o sin permiso de carga. Nunca se muestran salud, ciclo ni finanzas.</p>
        </div>
      ) : null}
      {fichas.length ? (
        // En el móvil las cuentas llevan su resumen en su tarjeta; las fichas, en esta lista
        <section aria-labelledby="fichas-compare" className="mb-4 rounded-lg border px-3 md:hidden" data-testid="fichas-compare">
          <h2 id="fichas-compare" className="pt-3 text-sm font-semibold">Sin cuenta</h2>
          <ul className="divide-y">
            {table.filter((r) => isFicha.has(r.id)).map((r) => (
              <li key={r.id}>
                <Link href={`/coach/athletes/${r.id}/seguimiento`} className="flex min-h-14 flex-col justify-center py-2 text-sm hover:bg-accent/50">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Carga 7 d {r.load7 ?? "—"} · Cumpl. 14 d {r.compliancePct != null ? `${r.compliancePct} %` : "—"} · Marca 30 d {r.best30 != null ? `${formatNum(r.best30, 2)} m` : "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <nav aria-label="Accesos de entrenadora" className="mb-4 flex flex-wrap gap-2">
        {links.some((l) => l.canPlan) ? (
          <Link href="/coach/multi" className="flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
            Planificar varios
          </Link>
        ) : null}
        {links.length ? (
          <a href="#comentar" className="flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
            Comentar en bloque
          </a>
        ) : null}
        <Link href="/coach/videos" className="flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
          Vídeos compartidos
        </Link>
        <Link href="/recovery/fisio" className="flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
          Protocolos de fisio
        </Link>
      </nav>
      {nutrition.length ? (
        <section aria-labelledby="pro-nutrition" className="mb-4 rounded-lg border p-3" data-testid="pro-nutrition-list">
          <h2 id="pro-nutrition" className="mb-1 text-sm font-semibold">Nutrición (solo lectura)</h2>
          <ul className="grid gap-1">
            {nutrition.map((c) => (
              <li key={c.id}>
                <Link href={`/coach/athletes/${c.id}/nutricion`} className="flex min-h-11 items-center justify-between rounded-md border px-3 text-sm hover:bg-accent">
                  {c.name} <span className="text-xs text-muted-foreground">diario, objetivos e informe</span>
                </Link>
                <Link href={`/coach/athletes/${c.id}/menus`} className="flex min-h-11 items-center justify-between rounded-md border border-t-0 px-3 text-sm hover:bg-accent" data-testid="pro-menus-link">
                  Menús para {c.name} <span className="text-xs text-muted-foreground">enviar un menú</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {links.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {links.map((l) => {
            const list = sessions.filter((s) => s.userId === l.athleteId);
            const row = table.find((r) => r.id === l.athleteId);
            return (
              <Card key={l.id} className="gap-2 py-4">
                <CardHeader className="px-4">
                  <CardTitle className="text-sm">{l.athlete.name ?? l.athlete.email}</CardTitle>
                </CardHeader>
                <CardContent className="px-4 text-sm">
                  {row ? (
                    <p className="mb-2 text-xs text-muted-foreground tabular-nums md:hidden">
                      Carga 7 d {row.load7 ?? "—"} · Cumpl. {row.compliancePct != null ? `${row.compliancePct} %` : "—"} · Marca {row.best30 != null ? `${formatNum(row.best30, 2)} m` : "—"}
                    </p>
                  ) : null}
                  {list.length ? (
                    <ul className="grid gap-1">
                      {list.map((s) => (
                        <li key={s.id}>
                          <Link href={`/coach/session/${s.id}?athleteId=${l.athleteId}`} className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-2 py-1.5 hover:bg-accent">
                            <span className="min-w-0 truncate">
                              {s.status === "PLANNED" ? "○ " : "✓ "}
                              {formatDate(s.date, { weekday: "short", day: "numeric" })} · {s.title ?? SESSION_TYPE_LABEL[s.type]}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {s.sessionRpe != null ? `RPE ${s.sessionRpe}` : ""}
                              {s.tss != null ? ` · ${formatNum(s.tss)} TSS` : ""}
                              {nComments.get(s.id) ? ` · 💬 ${nComments.get(s.id)}` : ""}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">Sin sesiones en estas fechas.</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : fichas.length ? null : (
        <p className="text-sm text-muted-foreground">
          Ningún atleta te ha dado acceso a sus sesiones. Las invitaciones se gestionan en{" "}
          <Link href="/settings" className="inline-flex min-h-11 items-center underline underline-offset-2">
            Ajustes
          </Link>
          .
        </p>
      )}
      {links.length ? (
        <div id="comentar" className="mt-4 scroll-mt-20">
          <BulkComment items={recentDone.map((s) => ({ id: s.id, athleteId: s.userId, label: `${nameOf.get(s.userId)} · ${formatDate(s.date, { weekday: "short", day: "numeric" })} · ${s.title ?? SESSION_TYPE_LABEL[s.type]}` }))} />
        </div>
      ) : null}
    </>
  );
}
