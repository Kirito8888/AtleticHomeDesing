import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";

import { FeeForm, FeeToggle, InviteMember, RemoveMember } from "@/components/clubs/club-forms";
import { EventForm, EventList } from "@/components/clubs/event-list";
import { NoticeBoard } from "@/components/clubs/notice-board";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { pageUser } from "@/lib/auth/page";
import { ApiError } from "@/lib/api";
import { clubSections } from "@/lib/clubs/club-layout";
import { loadClubPanel } from "@/lib/clubs/club-panel";
import { listNotices } from "@/lib/clubs/board-service";
import { ATTENDANCE_DAYS } from "@/lib/clubs/club-rules";
import { attendanceStats, listEvents } from "@/lib/clubs/events-service";
import { feeSummary, formatAmount } from "@/lib/clubs/fees";
import { listFees } from "@/lib/clubs/service";
import { addDays, today, toIsoDay } from "@/lib/dates";
import { formatDate, formatDateTime, SESSION_TYPE_LABEL } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Club · Atlenza" };

const ROLE_LABEL = { ADMIN: "Administradora", COACH: "Entrenadora", ATHLETE: "Atleta" } as const;

export default async function ClubPage(props: PageProps<"/clubs/[id]">) {
  const user = await pageUser();
  const { id } = await props.params;
  const me = await prisma.orgMember.findUnique({ where: { orgId_userId: { orgId: id, userId: user.id } }, include: { org: true } });
  if (!me || me.status !== "ACTIVE") notFound();
  const staff = me.role !== "ATHLETE";
  const panel = staff ? await loadClubPanel(user, id).catch((e) => (e instanceof ApiError ? null : Promise.reject(e))) : null;
  if (staff && !panel) notFound();
  const [fees, { events, rideAccess }, notices, attendance] = await Promise.all([listFees(user, id), listEvents(user, id), listNotices(user, id), attendanceStats(user, id)]);
  const myRate = staff ? null : attendance[0];
  const todayIso = toIsoDay(today());
  const summary = feeSummary(fees.map((f) => ({ amountCents: f.amountCents, status: f.status, dueDate: toIsoDay(f.dueDate) })), todayIso);
  const isAdmin = me.role === "ADMIN";

  // v3.2 O · «Ahora» como en Hoy: el próximo evento. La atleta solo ve su propio estado; el resumen es del staff (ya viene filtrado).
  const next = events.find((e) => !e.past && (staff || !e.myAnswer)) ?? null;

  const sections = clubSections({ role: me.role, hasPanel: !!panel });
  const h2 = "text-sm font-medium";

  return (
    <>
      <PageHeader title={me.org.name} description={`Tu rol: ${ROLE_LABEL[me.role]}.`} />
      {next ? (
        <section aria-label="Ahora" data-testid="club-now" className="mb-4 grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ahora</p>
            <h2 className="text-lg font-semibold leading-tight">{next.title}</h2>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(next.startsAt, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              {next.location ? ` · ${next.location}` : ""}
            </p>
            {staff && next.summary ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Sí {next.summary.yes} · No {next.summary.no} · Quizá {next.summary.maybe} · Sin respuesta {next.summary.none}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Por qué: aún no has respondido a este evento.</p>
            )}
          </div>
          {!staff ? (
            <Button asChild className="h-12 w-full sm:w-auto">
              <a href={`#ev-${next.id}`}>
                Responder <ArrowRight />
              </a>
            </Button>
          ) : null}
        </section>
      ) : null}
      {panel && sections.length > 1 ? (
        <nav aria-label="Secciones del club" className="mb-4 flex flex-wrap gap-2">
          {sections.map((x) => (
            <a key={x.id} href={`#${x.id}`} className="flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent">
              {x.label}
              {x.id === "alertas" && panel?.alerts.length ? ` (${panel.alerts.length})` : ""}
            </a>
          ))}
        </nav>
      ) : null}
      <div className="grid gap-6">
        <section id="avisos" aria-label="Avisos del club" className="grid scroll-mt-20 gap-2">
          <h2 className={h2}>Avisos</h2>
          <NoticeBoard orgId={id} notices={notices} staff={staff} />
        </section>
        <section id="eventos" aria-label="Eventos del club" className="grid scroll-mt-20 gap-2">
          <h2 className={h2}>Eventos</h2>
          <p className="text-xs text-muted-foreground">Responde en un toque. Solo ves tu respuesta; Atlenza no cobra nada ni tiene chat.</p>
          <EventList orgId={id} events={events} canDelete={staff} rideAccess={rideAccess} />
          {myRate ? (
            <p className="text-sm tabular-nums" data-testid="my-attendance">
              Tu asistencia ({ATTENDANCE_DAYS} días): {myRate.pct == null ? "sin datos" : `${myRate.pct} % (${myRate.present} de ${myRate.total})`}
            </p>
          ) : null}
          {staff ? (
            <details className="rounded-md border">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Crear un evento</summary>
              <div className="p-3 pt-0">
                <EventForm orgId={id} canFee={isAdmin} />
              </div>
            </details>
          ) : null}
        </section>
        {panel ? (
          <>
            <details id="asistencia" className="scroll-mt-20 rounded-md border">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Asistencia ({ATTENDANCE_DAYS} días)</summary>
              <ul className="grid gap-1 p-3 pt-0 text-sm tabular-nums" aria-label="Asistencia por atleta">
                {attendance.length ? (
                  attendance.map((a) => (
                    <li key={a.memberId} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate">{a.name}</span>
                      <span className="shrink-0 text-muted-foreground">{a.pct == null ? "sin datos" : `${a.pct} % (${a.present}/${a.total})`}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-muted-foreground">El club no tiene atletas.</li>
                )}
              </ul>
            </details>
            <section id="alertas" aria-label="Alertas de grupo" className="grid scroll-mt-20 gap-2">
              <h2 className={h2}>Alertas de grupo{panel.alerts.length ? ` (${panel.alerts.length})` : ""}</h2>
              {panel.alerts.length ? (
                <ul className="grid gap-1 text-sm">
                  {panel.alerts.map((a, i) => (
                    <li key={i} className="rounded-md border px-3 py-2">
                      <strong>{a.athlete}</strong> · {a.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Sin alertas hoy.</p>
              )}
            </section>

            <section id="cumplimiento" aria-label="Cumplimiento" className="grid scroll-mt-20 gap-2">
              <h2 className={h2}>Cumplimiento</h2>
              {panel.compare.length ? (
                <>
                  <ul className="grid gap-1 text-sm tabular-nums md:hidden" aria-label="Cumplimiento del club (móvil)">
                    {panel.compare.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                        <span className="min-w-0 truncate">{r.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          Carga {r.load7 ?? "—"} · Cumpl. {r.compliancePct != null ? `${r.compliancePct} %` : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden overflow-x-auto rounded-md border md:block">
                    <table className="w-full text-sm tabular-nums" aria-label="Cumplimiento del club">
                      <thead className="text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 text-left font-normal">Atleta</th>
                          <th className="px-3 py-1.5 text-right font-normal">Carga 7 d</th>
                          <th className="px-3 py-1.5 text-right font-normal">Cumpl. 14 d</th>
                        </tr>
                      </thead>
                      <tbody>
                        {panel.compare.map((r) => (
                          <tr key={r.id} className="border-t">
                            <td className="px-3 py-1.5">{r.name}</td>
                            <td className="px-3 py-1.5 text-right">{r.load7 ?? "—"}</td>
                            <td className="px-3 py-1.5 text-right">{r.compliancePct != null ? `${r.compliancePct} %` : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Aún no hay atletas activas en el club.</p>
              )}
              {panel.hidden ? <p className="text-xs text-muted-foreground">«—» o datos ausentes: la atleta no ha concedido ese permiso o ha limitado el tratamiento de sus datos.</p> : null}
            </section>

            <section id="calendario" aria-label="Calendario del club" className="grid scroll-mt-20 gap-2">
              <h2 className={h2}>Calendario colectivo</h2>
              {panel.calendar.length ? (
                <ul className="grid gap-1 text-sm">
                  {panel.calendar.map((s) => (
                    <li key={s.id} className="flex justify-between gap-2 rounded-md border px-3 py-1.5">
                      <span className="min-w-0 truncate">
                        {s.status === "PLANNED" ? "○ " : "✓ "}
                        {formatDate(new Date(`${s.day}T00:00:00Z`), { weekday: "short", day: "numeric" })} · {s.athlete}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{s.title ?? SESSION_TYPE_LABEL[s.type]}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Sin sesiones entre {formatDate(addDays(today(), -7), { day: "numeric", month: "short" })} y los próximos 14 días.</p>
              )}
            </section>

            <section id="miembros" aria-label="Miembros" className="grid scroll-mt-20 gap-2">
              <h2 className={h2}>Miembros ({panel.org.members.length})</h2>
              <ul className="grid gap-1 text-sm">
                {panel.org.members.map((m) => (
                  <li key={m.id} className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 py-1">
                    <span className="min-w-0 truncate">{m.user.name ?? m.user.email}</span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      {ROLE_LABEL[m.role]}
                      {m.status === "PENDING" ? " · pendiente" : ""}
                      {isAdmin && m.userId !== user.id ? <RemoveMember orgId={id} memberId={m.id} label={`Quitar a ${m.user.name ?? m.user.email}`} /> : null}
                    </span>
                  </li>
                ))}
              </ul>
              {isAdmin ? (
                <details className="rounded-md border">
                  <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Invitar a una persona</summary>
                  <div className="p-3 pt-0">
                    <InviteMember orgId={id} />
                  </div>
                </details>
              ) : null}
            </section>
          </>
        ) : null}
        {isAdmin || me.role === "ATHLETE" ? (
          <section id="cuotas" aria-label="Cuotas" className="grid scroll-mt-20 gap-2">
            <h2 className="text-sm font-medium">Cuotas</h2>
            <p className="text-xs text-muted-foreground">Apunte contable manual: Atlenza no cobra nada.</p>
            <p className="text-sm tabular-nums">
              Pagado {formatAmount(summary.paidCents)} · Pendiente {formatAmount(summary.pendingCents)}
              {summary.overdue ? ` · ${summary.overdue} vencida(s)` : ""}
            </p>
            {isAdmin && panel ? (
              <details className="rounded-md border">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Apuntar una cuota</summary>
                <div className="p-3 pt-0">
                  <FeeForm orgId={id} defaultDue={todayIso} athletes={panel.org.members.filter((m) => m.role === "ATHLETE").map((m) => ({ memberId: m.id, name: m.user.name ?? m.user.email }))} />
                </div>
              </details>
            ) : null}
            {fees.length ? (
              <ul className="grid gap-1 text-sm">
                {fees.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5">
                    <span className="min-w-0">
                      {f.concept}
                      {f.event ? " · evento" : ""}
                      {isAdmin ? ` · ${f.member.user.name ?? f.member.user.email}` : ""}
                      <span className="block text-xs text-muted-foreground">
                        {formatAmount(f.amountCents)} · vence {formatDate(f.dueDate, { day: "numeric", month: "short" })} ·{" "}
                        {f.status === "PAID" ? `pagada${f.paidAt ? ` el ${formatDate(f.paidAt, { day: "numeric", month: "short" })}` : ""}` : "pendiente"}
                      </span>
                    </span>
                    {isAdmin ? <FeeToggle orgId={id} feeId={f.id} paid={f.status === "PAID"} label={`${f.status === "PAID" ? "Marcar pendiente" : "Marcar pagada"}: ${f.concept}`} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sin cuotas apuntadas.</p>
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
