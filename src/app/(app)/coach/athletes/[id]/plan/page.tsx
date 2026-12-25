import Link from "next/link";
import { redirect } from "next/navigation";

import { FichaMesoActions } from "@/components/coach/ficha-plans";
import { PlanDayView } from "@/components/training/plan-day-view";
import { overlapDays } from "@/lib/ai-plan/service";
import { toIsoDay, today } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { pageFicha } from "@/lib/managed/page";
import { planOverview } from "@/lib/planning/plan-import/service";
import type { ParsedWeek, PlanBlock } from "@/lib/planning/plan-import/types";
import { prisma } from "@/lib/prisma";
import { dayView } from "@/lib/ai-plan/day-view";
import { annotateKg } from "@/lib/training/plan-to-form";
import { rmContext } from "@/lib/training/rm-service";

export const metadata = { title: "Plan de la atleta · Atlenza" };

type Section = { title: string | null; text: string };

/** El plan completo de una ficha: introducción, semanas con cada sesión y su tabla de ejercicios, y anexos. Solo su entrenadora. */
export default async function FichaPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, f, restricted, archived } = await pageFicha(id);
  if (restricted) redirect(`/coach/athletes/${id}`); // art. 18
  const mesos = await prisma.planMeso.findMany({ where: { userId: id }, orderBy: { startDate: "asc" }, select: { id: true, code: true, name: true, startDate: true, endDate: true, intro: true, annexes: true, status: true, source: true, weeks: true } });
  const days = await prisma.planDay.findMany({ where: { userId: id, mesoId: { in: mesos.map((m) => m.id) } }, orderBy: [{ date: "asc" }, { key: "asc" }] });
  const todayIso = toIsoDay(today());
  // v3.11 E4 · versiones, borradores y semanas tipo de la entrenadora
  const [overview, templates, overlaps, rm] = await Promise.all([
    planOverview(id),
    prisma.weekTemplate.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    Promise.all(mesos.map((m) => (m.status === "DRAFT" ? overlapDays(id, m.id, toIsoDay(m.startDate), toIsoDay(m.endDate)) : 0))),
    rmContext(id),
  ]);
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/coach/athletes/${id}`} className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← {f.alias}
        </Link>
      </p>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Plan de {f.alias}</h1>
      {!mesos.length ? <p className="rounded-lg border p-4 text-sm text-muted-foreground" data-testid="plan-empty">Todavía no hay ningún plan importado. Súbelo, créalo a mano o copia una semana tipo desde la ficha («Plan»).</p> : null}
      {mesos.map((m, k) => {
        const o = overview.find((x) => x.code === m.code)!;
        const mine = days.filter((d) => d.mesoId === m.id);
        const weeks = [...new Set(mine.map((d) => d.week ?? 0))].sort((a, b) => a - b);
        const intro = (m.intro as Section[] | null) ?? [];
        const annexes = (m.annexes as Section[] | null) ?? [];
        return (
          <section key={m.id} aria-label={m.name} className="mt-4 grid gap-3" data-testid="plan-meso">
            <div>
              <h2 className="text-lg font-semibold">{m.code} · {m.name}{m.status === "DRAFT" ? <span className="ml-2 rounded border px-1.5 py-0.5 align-middle text-xs font-normal">borrador</span> : null}</h2>
              <p className="text-sm text-muted-foreground">{formatDate(m.startDate)} – {formatDate(m.endDate)} · {mine.length} sesiones</p>
            </div>
            {archived ? null : (
              <FichaMesoActions
                key={`${m.code}-${o.variant}-${o.anchorDate}`}
                athleteId={id}
                primary={mesos.findIndex((x) => x.status === "DRAFT") === k}
                templates={templates}
                m={{ code: m.code, name: m.name, status: m.status, source: m.source, variant: o.variant, anchorDate: o.anchorDate, variants: o.variants, weeks: (m.weeks as ParsedWeek[]).flatMap((w) => (w.number != null ? [w.number] : [])), overlap: overlaps[k] }}
              />
            )}
            {intro.length ? (
              <details className="rounded-lg border px-3" data-testid="plan-intro">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Cómo leer el plan</summary>
                <div className="grid gap-3 pb-3 text-sm">
                  {intro.map((s, i) => (
                    <div key={i}>
                      {s.title ? <h3 className="font-medium">{s.title}</h3> : null}
                      <p className="whitespace-pre-line text-muted-foreground">{s.text}</p>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
            {weeks.map((w) => {
              const wd = mine.filter((d) => (d.week ?? 0) === w);
              const current = wd.some((d) => d.date && toIsoDay(d.date) >= todayIso) && !weeks.some((x) => x < w && mine.some((d) => (d.week ?? 0) === x && d.date && toIsoDay(d.date) >= todayIso));
              return (
                <details key={w} open={current} className="rounded-lg border px-3" data-testid="plan-week">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium">
                    <span>Semana {w || "—"}</span>
                    <span className="text-xs font-normal text-muted-foreground">{wd[0]?.weekTitle?.split(" · ").slice(-1)[0] ?? ""}</span>
                  </summary>
                  <div className="pt-2">
                    {wd.map((d) => (
                      <div key={d.id}>
                        <PlanDayView blocks={annotateKg(dayView(d).blocks as PlanBlock[], rm.rms, rm.aliases, rm.step, rm.round)} heading={`${d.date ? formatDate(d.date, { weekday: "long", day: "numeric", month: "long" }) : ""} · ${d.title}${d.taperPct ? ` · afinamiento −${d.taperPct} %` : ""}`} />
                        {m.source === "MANUAL" && !archived ? (
                          <Link href={`/coach/athletes/${id}/plan/day/${d.id}`} className="mb-3 inline-flex min-h-11 items-center text-sm underline underline-offset-2">Editar {d.title}</Link>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </details>
              );
            })}
            {annexes.length ? (
              <details className="rounded-lg border px-3" data-testid="plan-annexes">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Anexos</summary>
                <div className="grid gap-3 pb-3 text-sm">
                  {annexes.map((s, i) => (
                    <div key={i}>
                      {s.title ? <h3 className="font-medium">{s.title}</h3> : null}
                      <p className="whitespace-pre-line text-muted-foreground">{s.text}</p>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </section>
        );
      })}
    </>
  );
}
