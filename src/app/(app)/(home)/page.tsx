import Link from "next/link";
import { Activity, Apple, Brain, CalendarDays, ChevronRight, HeartPulse, ListChecks, ListTodo, Target, Trophy, Wallet } from "lucide-react";

import { SleepAndGlucose } from "@/components/health/glucose-day";
import { glucoseForDay } from "@/lib/health/series-service";
import { FastingToday } from "@/components/nutrition/fasting-today";
import { fastingToday } from "@/lib/nutrition/fasting-service";
import { NowCard } from "@/components/today/now-card";
import { QuickLog } from "@/components/today/quick-log";
import { todayActions } from "@/lib/today/actions";
import { athleteToday } from "@/lib/today/athlete-service";
import { RecoveryConsentNotice } from "@/components/coach/recovery-consent-notice";
import { pendingRecoveryConfirmation } from "@/lib/coach/recovery-consent";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { OfflineDayCache } from "@/components/offline-day-cache";
import { RuleAlerts } from "@/components/rules/rule-alerts";
import { RulesNotice } from "@/components/rules/rules-notice";
import { ReturnStepCard } from "@/components/recovery/return-step-card";
import { CompeteStatusCard } from "@/components/planning/compete-status";
import { nextCompeteStatus } from "@/lib/planning/compete-service";
import { returnProposal, stepCardData } from "@/lib/recovery/return-step-service";
import { bedtimeTonight } from "@/lib/recovery/bedtime-service";
import { HabitsCard } from "@/components/study/habits-card";
import { Stat } from "@/components/stat";
import { explainPmc, explainReadiness } from "@/lib/training/explain";
import { readinessStatus, StatusLabel, tsbStatus } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { pageUser } from "@/lib/auth/page";
import { getDashboard } from "@/lib/dashboard";
import { prisma } from "@/lib/prisma";
import { getPrefs } from "@/lib/rules/prefs-service";
import { listGoals } from "@/lib/goals/service";
import { goalValue } from "@/lib/goals/goals";
import { currentFocus, reviewWeek } from "@/lib/review/service";
import { diffDays, today, toIsoDay } from "@/lib/dates";
import { formatDate, formatDuration, formatEur, formatNum, READINESS_LABEL, SESSION_TYPE_LABEL } from "@/lib/format";

function Widget({ title, icon: Icon, href, id, children, hide }: { title: string; icon: React.ElementType; href?: string; id?: string; children: React.ReactNode; hide?: boolean }) {
  if (hide) return null;
  return (
    <Card id={id} className="scroll-mt-20 gap-3 py-4">
      <CardHeader className="flex flex-row items-center justify-between px-4">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Icon className="size-4 text-muted-foreground" /> {title}
        </CardTitle>
        {href ? (
          <Link href={href} className="flex min-h-11 items-center text-xs text-muted-foreground hover:text-foreground" aria-label={`Ver ${title}`}>
            Ver <ChevronRight className="size-3.5" />
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const user = await pageUser();
  const [d, prefs, onb, focus, goals, reviewed, recoveryPending, fasting, glucoseToday, returnProp, compete] = await Promise.all([
    getDashboard(user.id),
    getPrefs(user.id),
    prisma.user.findUnique({ where: { id: user.id }, select: { onboardedAt: true, createdAt: true } }),
    currentFocus(user.id),
    listGoals(user.id),
    prisma.weeklyReview.count({ where: { userId: user.id, weekStart: reviewWeek() } }),
    pendingRecoveryConfirmation(user.id),
    fastingToday(user.id),
    glucoseForDay(user.id, toIsoDay(today())),
    returnProposal(user.id),
    nextCompeteStatus(user.id), // v3.9 AT11 · condiciones para competir (solo la dueña)
  ]);
  const openGoals = goals.filter((g) => !g.doneAt).slice(0, 3);
  // Sábado o domingo sin revisar: se invita a hacerla
  const reviewDue = !reviewed && [0, 6].includes(today().getUTCDay());
  const off = (m: string) => (prefs.hiddenModules as readonly string[]).includes(m);
  const readiness = d.recovery?.readinessScore ?? null;
  const rStatus = readinessStatus(readiness);
  const rParts = (d.recovery?.readinessParts ?? {}) as Parameters<typeof explainReadiness>[0]["parts"] & { label?: keyof typeof READINESS_LABEL; usedWeight?: number };
  const label = rParts.label;
  const cur = d.perf.current;
  const goal = d.nutrition.goal;
  const totals = d.nutrition.totals as Record<string, number>;
  // Cuenta nueva: sin sesiones, recuperación, tareas, objetivos ni competición.
  const isNewAccount = !d.perf.current && !d.recovery && !d.sessions.length && !d.tasks.length && !openGoals.length && !d.nextCompetition;
  const hidden = prefs.hiddenModules as readonly string[];
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const planned = d.sessions.find((s) => s.status === "PLANNED");
  const athlete = await athleteToday(user.id, d.day, new Date(), prefs, returnProp ? stepCardData(returnProp) : null, hidden);
  const now = todayActions({
    sessions: d.sessions,
    dueCards: d.dueCards,
    mealsLogged: d.nutrition.entries.map((e) => e.mealType),
    hour,
    weekday: today().getUTCDay(),
    reviewed: reviewed > 0,
    light: d.dailyLight,
    hidden,
    pmcWhy: cur ? explainPmc(cur) : null,
    athlete,
    kcal: { eaten: totals.kcal ?? 0, goal: goal?.kcal ?? null },
    alerts: d.ruleAlerts.length,
  });
  // v3.22 · Solo consulta si la persona puso su hora de levantarse
  const tonight = hidden.includes("recovery") ? null : await bedtimeTonight(user.id, prefs);
  // «Serie»: la sesión de fuerza planificada de hoy, o una nueva de fuerza.
  const setHref = planned?.type === "STRENGTH" ? `/training/${planned.id}/edit` : "/training/new?type=STRENGTH";
  const daysToComp = d.nextCompetition ? diffDays(d.nextCompetition.startAt, today()) : null;

  return (
    <>
      <PageHeader
        title={`Hola${user.name ? `, ${user.name.split(" ")[0]}` : ""}`}
        description={formatDate(d.day, { weekday: "long", day: "numeric", month: "long" })}
        action={
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/glance">De un vistazo</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/planning/week-all">Semana</Link>
            </Button>
          </div>
        }
      />

      <NowCard main={now.main} rest={now.rest} summary={now.summary} />
      <QuickLog day={d.day} hidden={hidden} setHref={setHref} />
      {tonight ? (
        <Link href="/recovery#acostarme" prefetch={false} data-testid="today-bedtime" className="mb-4 flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 text-sm hover:bg-accent">
          <span>Esta noche, acuéstate hacia las</span>
          <span className="font-semibold tabular-nums">{tonight.bedtime}</span>
        </Link>
      ) : null}

      {/* v3.12 E8 · solo un enlace, sin cifras ni prefetch: «Hoy» no hace ninguna consulta más (docs/rendimiento-v3-12.md) */}
      {user.role === "COACH" ? (
        <Link href="/coach/athletes" prefetch={false} data-testid="today-coach" className="mb-4 flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 text-sm hover:bg-accent">
          <span>
            <span className="font-medium">Tus atletas</span>: planes, competiciones y registros por revisar
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}

      {recoveryPending ? <RecoveryConsentNotice primary={false} /> : null}

      {d.injuryAlert ? (
        // `role="status"` en un <a> le quita el nombre accesible (axe link-name): el aviso va en un contenedor y el enlace dentro
        <div role="status" className="mb-4">
          <Link
            href="/recovery"
            className={
              d.injuryAlert.level === "warn"
                ? "block rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
                : "block rounded-md border p-3 text-sm text-muted-foreground"
            }
          >
            🩹 {d.injuryAlert.message}
          </Link>
        </div>
      ) : null}

      {onb && !onb.onboardedAt ? (
        <Link href="/welcome" className="mb-4 block rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
          👋 <span className="font-medium">Configura Atlenza en 1 minuto</span>: elige tus módulos, tu perfil y cuándo no molestarte.
        </Link>
      ) : null}
      {focus || reviewDue ? (
        <Link href="/review" className="mb-4 block rounded-md border p-3 text-sm">
          {focus ? (
            <>
              🎯 <span className="font-medium">Foco de la semana:</span> {focus}
            </>
          ) : null}
          {reviewDue ? <span className={focus ? "mt-1 block text-xs text-muted-foreground" : "font-medium"}>📝 Toca la revisión semanal (5 min)</span> : null}
        </Link>
      ) : null}
      <OfflineDayCache paths={d.offlinePaths} />
      <Link
        href="/recovery"
        role="status"
        aria-label="Semáforo del día"
        className={
          d.dailyLight.level === "red"
            ? "mb-4 flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
            : d.dailyLight.level === "amber"
              ? "mb-4 flex items-start gap-3 rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm"
              : "mb-4 flex items-start gap-3 rounded-md border p-3 text-sm"
        }
      >
        <span aria-hidden className={d.dailyLight.level === "red" ? "mt-0.5 size-3 shrink-0 rounded-full bg-destructive" : d.dailyLight.level === "amber" ? "mt-0.5 size-3 shrink-0 rounded-full bg-amber-500" : "mt-0.5 size-3 shrink-0 rounded-full bg-emerald-500"} />
        <span>
          <span className="font-medium">{d.dailyLight.label}</span>
          {d.dailyLight.reasons.length ? <span className="block text-xs text-muted-foreground">{d.dailyLight.reasons.join(" · ")}</span> : null}
        </span>
      </Link>
      {!prefs.rulesNoticeSeenAt && onb && onb.createdAt < new Date("2026-12-12T00:00:00Z") ? <RulesNotice /> : null}
      {returnProp ? <div className="mb-4"><ReturnStepCard data={stepCardData(returnProp)} primary={false} /></div> : null}
      {compete && !off("training") ? <CompeteStatusCard data={compete} /> : null}
      <div id="avisos" className="scroll-mt-20">
        <RuleAlerts alerts={d.ruleAlerts} />
      </div>
      <RuleAlerts alerts={d.womenAlerts} label="Avisos de salud" link={{ href: "/recovery/women", text: "Salud de la mujer" }} />
      <RuleAlerts alerts={d.equipmentAlerts} label="Avisos de material" link={{ href: "/training/equipment", text: "Ver material" }} />

      {d.lightSuggestion ? (
        <Link href={`/training/${d.lightSuggestion.sessionId}`} role="status" className="mb-4 block rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
          💡 {d.lightSuggestion.reason}: hoy tienes disponible la versión suave de tu sesión. Tócala para elegirla.
        </Link>
      ) : null}

      {isNewAccount ? (
        <div className="mb-4">
          <EmptyState
            icon={Activity}
            title="Empieza por tu primer entreno"
            text="Registra una sesión y verás aquí tu carga, tu recuperación y lo que toca después. También puedes anotar cómo has dormido."
            action={{ href: "/training/new", label: "Registrar mi primer entreno" }}
          />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Widget hide={off("recovery")} title="Readiness" icon={HeartPulse} href="/recovery">
          {readiness != null && rStatus ? (
            <div className="grid gap-2">
              <div className="flex items-end justify-between gap-2">
                <div className="text-5xl font-semibold tabular-nums">{Math.round(readiness)}</div>
                <StatusLabel status={rStatus}>{label ? READINESS_LABEL[label] : ""}</StatusLabel>
              </div>
              <p data-testid="readiness-why" className="text-xs text-muted-foreground">
                {explainReadiness({ score: readiness, label, parts: rParts, usedWeight: rParts.usedWeight })}
              </p>
            </div>
          ) : (
            <EmptyState icon={HeartPulse} title="Aún no has registrado sueño y VFC hoy" text="Con ellos calculamos tu readiness." action={{ href: "/recovery", label: "Registrar recuperación" }} />
          )}
        </Widget>

        <Widget hide={off("training")} title="Forma (PMC)" icon={Activity} href="/training/performance">
          {cur ? (
            <div className="grid gap-2">
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Fitness" value={formatNum(cur.ctl)} swatch="--series-1" />
                <Stat label="Fatiga" value={formatNum(cur.atl)} swatch="--series-2" />
                <Stat label="Forma" value={formatNum(cur.tsb)} swatch="--series-3" />
              </div>
              <StatusLabel status={tsbStatus(cur.tsb)} className="text-xs">
                <span data-testid="pmc-why">{explainPmc(cur)}</span>
              </StatusLabel>
            </div>
          ) : (
            <EmptyState icon={Activity} title="Aún no hay carga calculada" text="La carga (fitness, fatiga y forma) sale de tus sesiones y te dice si puedes apretar o descansar." action={{ href: "/training/new", label: "Registrar una sesión" }} />
          )}
        </Widget>

        <Widget hide={off("training")} title="Hoy toca" icon={CalendarDays} href="/training">
          {d.sessions.length ? (
            <ul className="grid gap-2">
              {d.sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <Link href={`/training/${s.id}`} className="flex min-h-11 min-w-0 items-center truncate font-medium hover:underline">
                    {s.title ?? SESSION_TYPE_LABEL[s.type]}
                  </Link>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {s.status === "PLANNED" ? (s.durationSec ? `○ ~${Math.round(s.durationSec / 60)} min` : "Planificada") : s.tss != null ? `${formatNum(s.tss)} TSS` : formatDuration(s.durationSec)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Sin sesiones hoy. Planifica una para que «Hoy» te diga cuándo y por qué entrenarla.</p>
          )}
          {d.nextCompetition && daysToComp != null ? (
            <p className="mt-3 flex items-center gap-2 border-t pt-3 text-sm">
              <Trophy className="size-4 text-muted-foreground" />
              <Link href={`/planning/competition/${d.nextCompetition.id}`} className="min-w-0 truncate underline-offset-2 hover:underline">
                {d.nextCompetition.title}
              </Link>
              <span className="ml-auto shrink-0 font-medium tabular-nums">{daysToComp === 0 ? "¡Hoy!" : `en ${daysToComp} d`}</span>
            </p>
          ) : null}
        </Widget>

        <Widget hide={off("nutrition")} title="Nutrición" icon={Apple} href="/nutrition">
          {goal ? (
            <div className="grid gap-2.5">
              {(
                [
                  ["Kcal", totals.kcal, goal.kcal, ""],
                  ["Proteína", totals.proteinG, goal.proteinG, "g"],
                  ["Hidratos", totals.carbsG, goal.carbsG, "g"],
                  ["Grasa", totals.fatG, goal.fatG, "g"],
                ] as const
              ).map(([name, value, target, unit]) => (
                <div key={name} className="grid gap-1">
                  <div className="flex justify-between text-xs">
                    <span>{name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {Math.round(value)} / {target}
                      {unit}
                    </span>
                  </div>
                  <Progress value={(value / target) * 100} aria-label={name} />
                </div>
              ))}
              {d.nutrition.isTrainingDay ? <p className="text-xs text-muted-foreground">Objetivo ajustado: día de entreno.</p> : null}
            </div>
          ) : (
            <EmptyState icon={Apple} title={`${Math.round(totals.kcal)} kcal registradas`} text="Con un objetivo ves cuánto te falta de cada macro y se ajusta en los días de entreno." action={{ href: "/settings", label: "Definir mi objetivo" }} />
          )}
          {fasting ? <FastingToday status={fasting.status} activeId={fasting.activeId} /> : null}
          {d.recovery?.sleepHours != null || glucoseToday ? (
            <div className="mt-3">
              <SleepAndGlucose sleepHours={d.recovery?.sleepHours ?? null} glucose={glucoseToday} unit={prefs.glucoseUnit} target={prefs.glucoseTarget} />
            </div>
          ) : null}
        </Widget>

        <Widget hide={off("finance")} title="Finanzas" icon={Wallet} href="/finance">
          {d.budgetAlerts.length ? (
            <ul className="grid gap-2">
              {d.budgetAlerts.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2 text-sm">
                  <StatusLabel status={b.state === "EXCEEDED" ? "critical" : "warning"}>{b.category.name}</StatusLabel>
                  <span className="text-muted-foreground tabular-nums">
                    {formatEur(b.spentCents)} / {formatEur(b.budgetCents)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid gap-1">
              <StatusLabel status="good">Presupuestos dentro de lo previsto</StatusLabel>
              <p className="text-xs text-muted-foreground">Solo avisamos cuando una categoría pasa del umbral de su presupuesto.</p>
            </div>
          )}
        </Widget>

        <Widget hide={off("study")} title="Estudio y tareas" icon={Brain} href="/study">
          <div className="grid gap-3">
            <p className="text-sm">
              <span className="text-2xl font-semibold tabular-nums">{d.dueCards}</span>{" "}
              <span className="text-muted-foreground">flashcards para repasar</span>
            </p>
            {d.nextExam ? (
              <p className="text-sm">
                📚 Examen de <span className="font-medium">{d.nextExam.subject}</span>{" "}
                <span className="text-muted-foreground">
                  {diffDays(new Date(`${d.nextExam.date}T00:00:00Z`), today()) === 0 ? "hoy" : `en ${diffDays(new Date(`${d.nextExam.date}T00:00:00Z`), today())} d`}
                </span>
              </p>
            ) : null}
            {d.examClashes.map((c) => (
              <Link key={c.id} href="/study/schedule" role="status" className="block rounded-md border border-amber-500/50 bg-amber-500/5 p-2 text-xs">
                «{c.title}» {c.kind === "EXAM" ? "cae el día" : "es la víspera"} del examen de {c.subject}
              </Link>
            ))}
            {d.tasks.length ? (
              <ul className="grid gap-1.5 border-t pt-3">
                {d.tasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <ListTodo className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 truncate">{t.title}</span>
                    {t.priority === "URGENT" || t.priority === "HIGH" ? (
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t.priority === "URGENT" ? "Urgente" : "Alta"}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Widget>

        {openGoals.length ? (
          <Widget title="Objetivos" icon={Target} href="/goals">
            <ul className="grid gap-2 text-sm">
              {openGoals.map((g) => (
                <li key={g.id} className="grid gap-1">
                  <div className="flex justify-between gap-2">
                    <span className="truncate">{g.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {goalValue(g.kind, g.progress.current, g.unit)} / {goalValue(g.kind, g.target, g.unit)}
                    </span>
                  </div>
                  <Progress value={g.progress.pct * 100} aria-label={`Progreso de ${g.title}`} />
                </li>
              ))}
            </ul>
          </Widget>
        ) : null}

        <Widget hide={off("study")} title="Hábitos" icon={ListChecks} id="habitos">
          <HabitsCard habits={d.habits} today={d.day} />
        </Widget>
      </div>
    </>
  );
}
