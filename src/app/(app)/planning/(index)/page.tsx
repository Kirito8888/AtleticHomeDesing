import Link from "next/link";

import { AiBadge } from "@/components/ai/ai-badge";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { CompetitionImport } from "@/components/competition/competition-tools";
import { PageHeader } from "@/components/page-header";
import { EVENT_META, LEVEL_META, PHASE_LABEL, type EventType } from "@/components/planning/meta";
import { PlanImportSheet } from "@/components/planning/plan-import-sheet";
import { PlanVersions, type VariantDay } from "@/components/planning/plan-versions";
import { AddPlanningSheet, DeleteButton } from "@/components/planning/planning-forms";
import { TaskList, type TaskItem } from "@/components/planning/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { addDays, dateOnly, startOfIsoWeek, today, toIsoDay } from "@/lib/dates";
import { SESSION_TYPE_LABEL, capitalizeFirst, formatDate, formatNum } from "@/lib/format";
import { sessionHeadline } from "@/lib/training/disciplines";
import { agendaForDay, tasksDuePerDay } from "@/lib/planning/agenda";
import { hrvWeekRanges } from "@/lib/planning/plan-import/hrv-weeks";
import { planOverview } from "@/lib/planning/plan-import/service";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { cyclePredictions } from "@/lib/health/cycle-service";
import { fromMin, slotsOnDay } from "@/lib/study/schedule";
import { listSlots } from "@/lib/study/schedule-service";

export const metadata = { title: "Planificación · Atlenza" };

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];
const PRIORITY_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;

export default async function PlanningPage({ searchParams }: PageProps<"/planning">) {
  const user = await pageUser();
  const { month: raw, day: rawDay } = await searchParams;
  const now = today();
  const month = typeof raw === "string" && /^\d{4}-\d{2}$/.test(raw) ? raw : toIsoDay(now).slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const gridStart = startOfIsoWeek(first);
  const gridEnd = addDays(startOfIsoWeek(last), 6);
  const prev = toIsoDay(new Date(Date.UTC(y, m - 2, 1))).slice(0, 7);
  const next = toIsoDay(new Date(Date.UTC(y, m, 1))).slice(0, 7);

  const [cycles, events, sessions, allCycles, tasks, planMesos, variantDays, slots, hrvWeeks, predictions] = await Promise.all([
    prisma.trainingCycle.findMany({
      where: { userId: user.id, startDate: { lte: gridEnd }, endDate: { gte: gridStart } },
      orderBy: [{ level: "asc" }, { startDate: "asc" }],
    }),
    prisma.calendarEvent.findMany({ where: { userId: user.id, startAt: { gte: gridStart, lte: gridEnd } }, orderBy: { startAt: "asc" } }),
    prisma.trainingSession.findMany({
      where: { userId: user.id, date: { gte: gridStart, lte: gridEnd } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, date: true, title: true, type: true, status: true, tss: true,
        track: { select: { modality: true, distanceM: true, avgPaceSecPerKm: true, intervals: { select: { distanceM: true, timeSec: true } } } },
        technical: { select: { event: true, bestMarkM: true } },
        strength: { select: { tonnageKg: true, _count: { select: { sets: true } } } },
      },
    }),
    prisma.trainingCycle.findMany({ where: { userId: user.id, endDate: { gte: addDays(now, -365) } }, select: { id: true, name: true, level: true }, orderBy: { startDate: "desc" } }),
    prisma.task.findMany({ where: { userId: user.id, status: { in: ["TODO", "IN_PROGRESS"] } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }] }),
    planOverview(user.id),
    prisma.planDay.findMany({
      where: { userId: user.id, variant: { not: null } },
      orderBy: [{ date: { sort: "asc", nulls: "last" } }, { relDay: "asc" }],
      select: { id: true, variant: true, date: true, relDay: true, title: true, meso: { select: { code: true } } },
    }),
    listSlots(user.id),
    hrvWeekRanges(user.id),
    // Días previstos de regla o síntomas (solo para ella; cálculo local, nunca sale de aquí).
    cyclePredictions(user.id, toIsoDay(gridStart), toIsoDay(gridEnd)),
  ]);
  const variantItems: VariantDay[] = variantDays.map((d) => ({
    id: d.id,
    meso: d.meso.code,
    variant: d.variant!,
    date: d.date ? toIsoDay(d.date) : null,
    relDay: d.relDay,
    title: d.title,
  }));

  const predicted = new Map(predictions.map((p) => [p.date, p]));
  const dueByDay = tasksDuePerDay(tasks);
  const selectedDay = typeof rawDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : null;
  const agenda = selectedDay
    ? agendaForDay(selectedDay, {
        sessions: sessions.map((s) => ({
          ...s,
          headline: s.status === "COMPLETED" ? sessionHeadline({ technical: s.technical, track: s.track, strength: s.strength ? { tonnageKg: s.strength.tonnageKg, setCount: s.strength._count.sets } : null }) : "",
        })),
        events,
        tasks,
        cycles,
      })
    : null;
  const daySlots = selectedDay ? slotsOnDay(slots, selectedDay) : [];
  // v2.9 · N4 · Bloques de estudio del día (los del plan de exámenes y los de la ruta de cada asignatura)
  const dayStudy = selectedDay
    ? await prisma.studyPlanBlock.findMany({
        where: { userId: user.id, date: dateOnly(selectedDay) },
        orderBy: [{ subject: "asc" }, { createdAt: "asc" }],
        select: { id: true, subject: true, minutes: true, done: true, moduleId: true, topic: { select: { name: true } } },
      })
    : [];

  const days: Date[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const todayIso = toIsoDay(now);
  const monthLabel = capitalizeFirst(formatDate(first, { month: "long", year: "numeric" }));
  const monthEvents = events.filter((e) => e.startAt >= first && e.startAt <= last);
  const taskItems: TaskItem[] = tasks
    .map((t) => ({ id: t.id, title: t.title, priority: t.priority, status: t.status, dueDate: t.dueDate ? toIsoDay(t.dueDate) : null, repeatUnit: t.repeatUnit, repeatEvery: t.repeatEvery }))
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  return (
    <>
      <PageHeader title="Planificación" description="Periodización, eventos y tareas" action={
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/planning/week-all">Mi semana</Link>
            </Button>
            <PlanImportSheet />
            <AddPlanningSheet cycles={allCycles} defaultDate={todayIso} />
          </div>
        }
      />

      <nav aria-label="Más de planificación" className="mb-2 flex flex-wrap gap-x-4 text-sm">
        <Link href="/review" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Revisión semanal
        </Link>
      </nav>

      <div className="mb-3 flex items-center justify-between">
        <Button asChild variant="ghost" size="icon" aria-label="Mes anterior">
          <Link href={`?month=${prev}`}>
            <ChevronLeft />
          </Link>
        </Button>
        <h2 className="text-lg font-semibold">{monthLabel}</h2>
        <Button asChild variant="ghost" size="icon" aria-label="Mes siguiente">
          <Link href={`?month=${next}`}>
            <ChevronRight />
          </Link>
        </Button>
      </div>

      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Object.entries(LEVEL_META).map(([k, l]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-4 rounded-full" style={{ background: l.color }} /> {l.label}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-xs">
        {WEEKDAYS.map((w) => (
          <div key={w} className="bg-muted py-1 text-center font-medium text-muted-foreground">
            {w}
          </div>
        ))}
        {days.map((d) => {
          const iso = toIsoDay(d);
          const inMonth = d >= first && d <= last;
          const dayCycles = cycles.filter((c) => c.startDate <= d && c.endDate >= d);
          const dayEvents = events.filter((e) => e.startAt <= d && (e.endAt ?? e.startAt) >= d);
          const done = sessions.filter((s) => toIsoDay(s.date) === iso && s.status === "COMPLETED").length;
          const planned = sessions.filter((s) => toIsoDay(s.date) === iso && s.status === "PLANNED").length;
          const due = dueByDay.get(iso) ?? 0;
          const hrv = hrvWeeks.some((w) => w.start <= iso && w.end >= iso);
          const exam = slots.some((x) => x.kind === "EXAM" && x.date === iso);
          return (
            <Link
              key={iso}
              href={`?month=${month}&day=${iso}#dia`}
              scroll={false}
              aria-label={`Ver ${formatDate(iso, { weekday: "long", day: "numeric", month: "long" })}`}
              aria-current={iso === selectedDay ? "date" : undefined}
              className={cn(
                "flex min-h-16 flex-col gap-0.5 bg-background p-1 hover:bg-accent sm:min-h-24",
                !inMonth && "bg-muted/40 text-muted-foreground",
                iso === selectedDay && "ring-2 ring-primary ring-inset",
              )}
            >
              <span className={cn("self-end tabular-nums", iso === todayIso && "rounded-full bg-primary px-1.5 text-primary-foreground")}>{d.getUTCDate()}</span>
              {(["MACRO", "MESO", "MICRO"] as const).map((lvl) => {
                const c = dayCycles.find((x) => x.level === lvl);
                return c ? (
                  <span key={lvl} title={`${LEVEL_META[lvl].label}: ${c.name}`} className="h-1 rounded-full" style={{ background: c.color ?? LEVEL_META[lvl].color }} />
                ) : null;
              })}
              <div className="mt-auto flex flex-wrap items-center gap-0.5">
                {dayEvents.map((e) => {
                  const Icon = EVENT_META[e.type as EventType].icon;
                  return (
                    <span key={e.id} title={`${EVENT_META[e.type as EventType].label}: ${e.title}`}>
                      <Icon className="size-3.5" aria-label={EVENT_META[e.type as EventType].label} />
                    </span>
                  );
                })}
                {done ? <span className="ml-auto text-2xs text-muted-foreground" title="Sesiones completadas">✓{done > 1 ? done : ""}</span> : null}
                {planned ? <span className="text-2xs text-muted-foreground" title="Sesiones planificadas">○{planned > 1 ? planned : ""}</span> : null}
                {due ? <span className="text-2xs text-muted-foreground" title="Tareas que vencen">□{due > 1 ? due : ""}</span> : null}
                {hrv ? <span className="rounded bg-sky-100 px-0.5 text-2xs font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-200" title="Semana de VFC: mide la VFC cada mañana">VFC</span> : null}
                {exam ? <span className="text-2xs text-amber-700 dark:text-amber-400" title="Examen">✎</span> : null}
                {predicted.get(iso) ? (
                  <span className="text-2xs text-rose-600 dark:text-rose-400" title={predicted.get(iso)!.period ? "Regla prevista" : "Síntomas previstos"}>
                    {predicted.get(iso)!.period ? "●" : "◦"}
                  </span>
                ) : null}
              </div>
            </Link>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        ✓ sesión hecha · ○ planificada · □ tarea que vence · ✎ examen{predicted.size ? " · ● regla prevista · ◦ síntomas previstos (solo tú lo ves)" : ""}. Toca un día para ver su detalle. ¿Sin plan?{" "}
        <Link href="/study/plan" className="font-medium text-foreground underline underline-offset-2">
          Créalo con IA
        </Link>{" "}
        <AiBadge />{" "}
        o{" "}
        <Link href="/planning/plan/new" className="font-medium text-foreground underline underline-offset-2">
          hazlo tú
        </Link>
        .
      </p>

      {agenda ? (
        <Card id="dia" className="mt-4 scroll-mt-4 gap-3 py-4">
          <CardHeader className="flex flex-row items-center justify-between px-4">
            <CardTitle className="text-sm">{capitalizeFirst(formatDate(agenda.day, { weekday: "long", day: "numeric", month: "long" }))}</CardTitle>
            <Link href={`/training/new`} className="text-xs text-muted-foreground hover:text-foreground">
              + Sesión
            </Link>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            {agenda.cycles.length ? (
              <p className="text-xs text-muted-foreground">
                {agenda.cycles.map((c) => `${LEVEL_META[c.level as keyof typeof LEVEL_META].label}: ${c.name}`).join(" · ")}
              </p>
            ) : null}
            {agenda.sessions.length ? (
              <ul className="grid gap-1" aria-label="Sesiones del día">
                {agenda.sessions.map((s) => (
                  <li key={s.id}>
                    <Link href={`/training/${s.id}`} className="flex justify-between gap-2 rounded-md border px-2 py-1.5 hover:bg-accent">
                      <span className="min-w-0">
                        <span className="block truncate">
                          {s.status === "PLANNED" ? "○ " : "✓ "}
                          {s.title ?? SESSION_TYPE_LABEL[s.type as keyof typeof SESSION_TYPE_LABEL]}
                        </span>
                        {s.headline ? <span className="block truncate text-xs text-muted-foreground tabular-nums">{s.headline}</span> : null}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{s.tss != null ? `${formatNum(s.tss)} TSS` : s.status === "PLANNED" ? "planificada" : ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {agenda.events.length ? (
              <ul className="grid gap-1" aria-label="Eventos del día">
                {agenda.events.map((e) => {
                  const meta = EVENT_META[e.type as EventType];
                  return (
                    <li key={e.id} className="flex items-center gap-2">
                      <meta.icon className="size-4 shrink-0 text-muted-foreground" />{" "}
                      {e.type === "COMPETITION" ? (
                        <Link href={`/planning/competition/${e.id}`} className="underline underline-offset-2">
                          {e.title}
                        </Link>
                      ) : (
                        e.title
                      )}
                      <span className="text-xs text-muted-foreground">· {meta.label}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {daySlots.length ? (
              <ul className="grid gap-1" aria-label="Clases y exámenes del día">
                {daySlots.map((c) => (
                  <li key={c.id} className={c.kind === "EXAM" ? "font-medium" : "text-muted-foreground"}>
                    {c.kind === "EXAM" ? "✎ Examen" : "Clase"} · {c.subject} · <span className="tabular-nums">{fromMin(c.startMin)}–{fromMin(c.endMin)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {dayStudy.length ? (
              <ul className="grid gap-1" aria-label="Estudio del día">
                {dayStudy.map((b) => (
                  <li key={b.id} className={b.done ? "text-muted-foreground line-through" : undefined}>
                    <Link href={b.moduleId ? `/study/modules/${b.moduleId}` : "/study/plan"} className="underline-offset-4 hover:underline">
                      Estudio · {b.subject}
                      {b.topic ? ` · ${b.topic.name}` : ""} · <span className="tabular-nums">{formatNum(b.minutes)} min</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {agenda.tasks.length ? (
              <ul className="grid gap-1" aria-label="Tareas que vencen">
                {agenda.tasks.map((t) => (
                  <li key={t.id}>□ {t.title}</li>
                ))}
              </ul>
            ) : null}
            {!agenda.sessions.length && !agenda.events.length && !agenda.tasks.length && !daySlots.length && !dayStudy.length ? (
              <p className="text-muted-foreground">Nada planificado este día.</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm">Eventos del mes</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            {monthEvents.length ? (
              <ul className="grid gap-2">
                {monthEvents.map((e) => {
                  const meta = EVENT_META[e.type as EventType];
                  return (
                    <li key={e.id} className="flex items-center gap-3 text-sm">
                      <meta.icon className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">
                          {e.type === "COMPETITION" ? (
                            <Link href={`/planning/competition/${e.id}`} className="underline-offset-2 hover:underline">
                              {e.title}
                            </Link>
                          ) : (
                            e.title
                          )}
                          {e.priority ? <span className="ml-1 text-xs text-muted-foreground">({e.priority})</span> : null}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {meta.label} · {formatDate(e.startAt)}
                          {e.endAt ? `–${formatDate(e.endAt)}` : ""}
                        </div>
                      </div>
                      <DeleteButton url={`/api/planning/events/${e.id}`} label={e.title} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sin eventos este mes.</p>
            )}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm">Ciclos activos</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            {cycles.length ? (
              <ul className="grid gap-2">
                {cycles.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 text-sm">
                    <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: c.color ?? LEVEL_META[c.level].color }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {LEVEL_META[c.level].label}
                        {c.phase ? ` · ${PHASE_LABEL[c.phase]}` : ""} · {formatDate(c.startDate)}–{formatDate(c.endDate)}
                      </div>
                    </div>
                    <DeleteButton url={`/api/planning/cycles/${c.id}`} label={c.name} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Crea un macrociclo y divídelo en mesociclos y microciclos.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {planMesos.length ? (
        <Card id="plan" className="mt-6 scroll-mt-4 gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm">Versiones del plan</CardTitle>
            <p className="text-xs text-muted-foreground">
              Elige qué versión pasa a tus entrenamientos. Cambiarla crea las sesiones de la nueva y retira las planificadas de la otra; lo que ya hiciste no se toca.
            </p>
          </CardHeader>
          <CardContent className="px-4">
            <PlanVersions mesos={planMesos} days={variantItems} />
          </CardContent>
        </Card>
      ) : null}

      <section className="mt-6 grid gap-3" aria-labelledby="tasks-h">
        <h2 id="tasks-h" className="text-lg font-semibold">
          Tareas
        </h2>
        <TaskList tasks={taskItems} todayIso={todayIso} />
      </section>
      <details id="competiciones" className="mt-4 rounded-md border p-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-medium">Importar calendario de competiciones (.ics, CSV, Excel o PDF)</summary>
        <div className="mt-3">
          <CompetitionImport />
        </div>
      </details>
    </>
  );
}
