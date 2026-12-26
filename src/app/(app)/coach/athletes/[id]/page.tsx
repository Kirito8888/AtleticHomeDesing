import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { FichaClaim } from "@/components/coach/ficha-claim";
import { FichaDelivery } from "@/components/coach/ficha-delivery";
import { FeeForm, FeeList } from "@/components/coach/ficha-fees";
import { FichaEdit } from "@/components/coach/ficha-edit";
import { TaperCard } from "@/components/competition/taper-card";
import { FichaCompetitions, FichaPlanLinks } from "@/components/coach/ficha-plans";
import { PendingSessions } from "@/components/coach/ficha-tracking";
import { FichaPrivacy } from "@/components/coach/ficha-privacy";
import { PlanImportSheet } from "@/components/planning/plan-import-sheet";
import { Button } from "@/components/ui/button";
import { addDays, toIsoDay, today } from "@/lib/dates";
import { formatDate, SESSION_TYPE_LABEL } from "@/lib/format";
import { activeClaim } from "@/lib/managed/claim-service";
import { incomeDescription } from "@/lib/managed/fees";
import { listFichaFees } from "@/lib/managed/fees-service";
import { pageFicha } from "@/lib/managed/page";
import { listPlanShares } from "@/lib/managed/plan-share-service";
import { planState } from "@/lib/managed/rules";
import { PENDING_DAYS } from "@/lib/managed/tracking";
import { taperProposal } from "@/lib/planning/taper-service";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Ficha de atleta · Atlenza" };

/** Ficha de una atleta sin cuenta: solo la ve su entrenadora (otra, 404). */
export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, f, restricted, archived } = await pageFicha(id);
  const back = (
    <p className="mb-2 text-sm">
      <Link href="/coach/athletes" className="inline-flex min-h-11 items-center underline underline-offset-2">
        ← Mis atletas
      </Link>
    </p>
  );
  const privacy = (
    <details data-testid="ficha-privacy" open={restricted} className="mb-3 rounded-lg border px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Privacidad: descargar, limitar o borrar</summary>
      <div className="pb-3">
        <FichaPrivacy id={id} alias={f.alias} restricted={restricted} />
      </div>
    </details>
  );
  // Art. 18: con el tratamiento limitado la ficha solo se conserva (no se consulta ni se enseña su plan)
  if (restricted)
    return (
      <>
        {back}
        <header className="mb-4">
          <h1 className="text-2xl font-bold tracking-tight">{f.alias}</h1>
          <p className="text-sm text-muted-foreground">sin cuenta · tratamiento limitado</p>
        </header>
        <p role="status" data-testid="ficha-restricted" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          El tratamiento de esta ficha está limitado (art. 18): los datos se conservan, pero no se puede planificar ni ver su plan hasta levantar la limitación.
        </p>
        {privacy}
      </>
    );
  const now = today();
  const todayIso = toIsoDay(now);
  const [lastDay, next, recent, comps, planComps, drafts, links, fees, claim] = await Promise.all([
    // un borrador no es un plan activo
    prisma.planDay.aggregate({ where: { userId: id, date: { not: null }, meso: { status: "ACTIVE" } }, _max: { date: true } }),
    prisma.trainingSession.findFirst({ where: { userId: id, status: "PLANNED", date: { gte: now } }, orderBy: { date: "asc" }, select: { date: true, title: true, type: true } }),
    prisma.trainingSession.findMany({ where: { userId: id, date: { gte: addDays(now, -PENDING_DAYS), lte: addDays(now, 14) } }, orderBy: { date: "desc" }, take: 40, select: { id: true, date: true, title: true, type: true, status: true, sessionRpe: true, durationSec: true, notes: true } }),
    prisma.calendarEvent.findMany({ where: { userId: id, type: "COMPETITION", startAt: { gte: now } }, orderBy: { startAt: "asc" }, take: 10, select: { id: true, title: true, startAt: true } }),
    prisma.planDay.findMany({ where: { userId: id, eventId: { not: null } }, select: { eventId: true } }),
    prisma.planMeso.count({ where: { userId: id, status: "DRAFT" } }),
    listPlanShares(user, id),
    listFichaFees(user, id),
    activeClaim(user, id),
  ]);
  const pending = recent.filter((s) => s.status === "PLANNED" && s.date <= now);
  const owed = fees.filter((x) => x.status === "PENDING").length;
  const fromPlan = new Set(planComps.map((x) => x.eventId));
  const taper = comps[0] ? await taperProposal(id, comps[0].id) : null;
  const hasPlan = (await prisma.planMeso.count({ where: { userId: id } })) > 0;
  const end = lastDay._max.date ? toIsoDay(lastDay._max.date) : null;
  const ps = planState(end, todayIso);
  const planText = ps.state === "none" ? "Sin plan activo" : ps.state === "ending" ? `⚠ El plan acaba en ${ps.days} ${ps.days === 1 ? "día" : "días"}` : `Plan activo hasta ${formatDate(lastDay._max.date!)}`;
  const meta = [f.discipline, f.category ?? (f.birthYear ? String(f.birthYear) : null), f.group ? `Grupo ${f.group}` : null].filter(Boolean).join(" · ");
  return (
    <>
      {back}
      <header className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">{f.alias}</h1>
        <p className="text-sm text-muted-foreground">sin cuenta{meta ? ` · ${meta}` : ""}{f.archivedAt ? " · archivada" : ""}</p>
      </header>
      <section aria-label="Ahora" data-testid="ficha-now" className="mb-4 grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ahora</p>
          <h2 className="text-lg font-semibold leading-tight">{planText}</h2>
          <p className="text-sm text-muted-foreground">{next ? `Próxima: ${formatDate(next.date)} · ${next.title}` : "Sin sesiones planificadas próximas"}</p>
        </div>
        {archived ? (
          <p className="text-sm text-muted-foreground">Ficha archivada: reactívala en «Datos de la ficha» para planificar.</p>
        ) : (
          <Button asChild className="h-12 w-full sm:w-auto">
            <Link href={drafts ? `/coach/athletes/${id}/plan` : `/coach/multi?athlete=${id}`}>
              {drafts ? "Revisar el borrador" : "Planificar"} <ArrowRight />
            </Link>
          </Button>
        )}
      </section>
      {/* v3.12 E6 · anotar lo hecho en 1–2 toques, sin salir de la ficha */}
      {archived ? null : (
        <PendingSessions
          fichaId={id}
          rows={pending.map((s) => ({ id: s.id, date: toIsoDay(s.date), title: s.title || SESSION_TYPE_LABEL[s.type], status: s.status, rpe: s.sessionRpe, durationMin: s.durationSec ? Math.round(s.durationSec / 60) : null, note: s.notes }))}
        />
      )}
      <Link href={`/coach/athletes/${id}/seguimiento`} className="mb-3 flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm font-medium hover:bg-accent" data-testid="ficha-tracking-link">
        Seguimiento: carga, cumplimiento, marcas y tests <ArrowRight className="size-4 shrink-0" aria-hidden />
      </Link>
      <Link href={`/coach/athletes/${id}/menus`} className="mb-3 flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm font-medium hover:bg-accent" data-testid="ficha-menus-link">
        Menús de comidas <ArrowRight className="size-4" aria-hidden />
      </Link>
      {hasPlan ? (
        <Link href={`/coach/athletes/${id}/plan`} className="mb-3 flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm font-medium hover:bg-accent" data-testid="ficha-plan-link">
          Ver el plan completo <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
      {!archived ? (
        <details data-testid="ficha-plan" className="mb-3 rounded-lg border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Plan (subir, crear o copiar)</summary>
          <div className="grid gap-2 pb-3 text-sm">
            <p className="text-muted-foreground">Sube el plan de esta atleta (PDF «día a día», Word de mesociclo, JSON o zip). Verás una vista previa y nada se guarda hasta que confirmes.</p>
            <PlanImportSheet athleteId={id} label="Subir plan" />
            <FichaPlanLinks athleteId={id} />
          </div>
        </details>
      ) : null}
      {hasPlan || links.length ? (
        <details data-testid="ficha-delivery" className="mb-3 rounded-lg border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Entregar a la atleta{links.length ? ` (${links.length} ${links.length === 1 ? "enlace" : "enlaces"})` : ""}</summary>
          <FichaDelivery id={id} archived={archived} links={links.map((l) => ({ id: l.id, createdAt: l.createdAt.toISOString(), expiresAt: l.expiresAt.toISOString() }))} />
        </details>
      ) : null}
      <details data-testid="ficha-comps" className="mb-3 rounded-lg border px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Competiciones{comps.length ? ` (${comps.length})` : ""}</summary>
        <FichaCompetitions athleteId={id} readOnly={archived} events={comps.map((c) => ({ id: c.id, title: c.title, when: formatDate(c.startAt), fromPlan: fromPlan.has(c.id) }))}>
          {taper && taper.days.length && !archived ? (
            <section aria-label={`Afinamiento para ${comps[0].title}`} className="rounded-md border p-3 [&_button]:min-h-11">
              <h3 className="mb-1 font-medium">Afinamiento para {comps[0].title}</h3>
              <TaperCard eventId={comps[0].id} athleteId={id} pct={taper.pct} nDays={taper.nDays} days={taper.days} applied={taper.applied} />
            </section>
          ) : null}
        </FichaCompetitions>
      </details>
      <details data-testid="ficha-sessions" className="mb-3 rounded-lg border px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Sesiones (±2 semanas)</summary>
        {recent.length ? (
          <ul className="divide-y pb-2 text-sm">
            {recent.map((s) => (
              <li key={s.id} className="flex min-h-11 items-center justify-between gap-2">
                <span className="min-w-0 truncate">{formatDate(s.date)} · {s.title || SESSION_TYPE_LABEL[s.type]}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{s.status === "COMPLETED" ? "hecha" : s.status === "PLANNED" ? "planificada" : "no hecha"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pb-3 text-sm text-muted-foreground">Aún no hay sesiones. Planifica con «Planificar» (semana tipo o plan) para llenarlas.</p>
        )}
      </details>
      <details data-testid="ficha-fees" className="mb-3 rounded-lg border px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Cuotas{owed ? ` (${owed} ${owed === 1 ? "pendiente" : "pendientes"})` : ""}</summary>
        <div className="grid gap-3 pb-3">
          {fees.length ? <FeeList fees={fees.map((x) => ({ ...x, draft: incomeDescription(x.concept, f.alias) }))} today={todayIso} label="Cuotas de la ficha" /> : <p className="text-sm text-muted-foreground">Sin cuotas apuntadas.</p>}
          {archived ? null : <FeeForm fichaId={id} today={todayIso} />}
          <Link href="/coach/cuotas" className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">Resumen del mes</Link>
        </div>
      </details>
      {!archived || claim ? (
        <details data-testid="ficha-claim" className="mb-3 rounded-lg border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Pasar a tener cuenta{claim ? " (enlace activo)" : ""}</summary>
          <FichaClaim id={id} archived={archived} hasNotes={Boolean(f.notes)} claim={claim ? { expiresAt: claim.expiresAt.toISOString() } : null} />
        </details>
      ) : null}
      <details data-testid="ficha-data" className="mb-3 rounded-lg border px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Datos de la ficha</summary>
        <div className="pb-3">
          <FichaEdit f={{ id, alias: f.alias, category: f.category, discipline: f.discipline, group: f.group, notes: f.notes, archived: Boolean(f.archivedAt) }} />
        </div>
      </details>
      {privacy}
    </>
  );
}
