import Link from "next/link";

import { RecoveryConsentNotice } from "@/components/coach/recovery-consent-notice";
import { pendingRecoveryConfirmation } from "@/lib/coach/recovery-consent";
import {
  AiConsentToggle,
  ChangeEmailForm,
  ChangePasswordForm,
  DeleteAccountForm,
  SignOutEverywhere,
} from "@/components/settings/account-forms";
import {
  CoachLinks,
  CustomExerciseForm,
  NutritionGoalForm,
  ProfileForm,
  RecomputeTssButton,
  ThresholdForm,
} from "@/components/settings/settings-forms";
import { PageHeader } from "@/components/page-header";
import { CalendarFeedSettings } from "@/components/settings/calendar-feed";
import { PasskeySettings } from "@/components/settings/passkeys";
import { listPasskeys } from "@/lib/auth/passkey";
import {
  HydrationForm,
  TrackForm,
} from "@/components/settings/carbs-form";
import { MacroRulesForm } from "@/components/settings/macro-rules-form";
import { CoachReport } from "@/components/settings/coach-report";
import { RotateKeys } from "@/components/settings/rotate-keys";
import { DemoAccounts } from "@/components/settings/demo-accounts";
import {
  AccessibilitySettings,
  MobileBarSettings,
  ModulesSettings,
  QuietHoursSettings,
  UsageSettings,
} from "@/components/settings/app-preferences";
import { usageByPath, usageSummary } from "@/lib/admin/usage";
import { buildNav, suggestBar } from "@/components/layout/nav-items";
import { hasSecondFactor } from "@/lib/auth/admin";
import { IntegrityCheck } from "@/components/settings/integrity-check";
import { listDemoAccounts } from "@/lib/demo/service";
import { ServerStatusView } from "@/components/settings/server-status";
import { RestoreForm } from "@/components/settings/restore-form";
import { serverStatus } from "@/lib/admin/status";
import { PushSettings } from "@/components/settings/push-settings";
import { TelegramSettings } from "@/components/settings/telegram-settings";
import { telegramStatus } from "@/lib/telegram/link";
import { env } from "@/lib/env";
import { appleConnectionState, EMPTY_DELIVERIES } from "@/lib/apple-fitness/delivery-service";
import { AppleFitnessSettings } from "@/components/settings/apple-fitness-settings";
import { GlucoseForm } from "@/components/settings/glucose-form";
import { StravaSettings } from "@/components/settings/strava-settings";
import { stravaStatus } from "@/lib/strava/service";
import { ReminderSettings } from "@/components/settings/reminder-settings";
import { RulesForm } from "@/components/settings/rules-form";
import { TwoFactorSettings } from "@/components/settings/two-factor";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AiProviderSettings } from "@/components/settings/ai-provider";
import { credentialView, DEFAULT_MODELS } from "@/lib/ai/credentials";
import { localBaseUrls, OPENAI_PRESETS } from "@/lib/ai/provider";
import { pageUser } from "@/lib/auth/page";
import { addDays, startOfIsoWeek, today, toIsoDay } from "@/lib/dates";
import { formatDate, formatDateTime, formatDuration } from "@/lib/format";
import { feedStatus } from "@/lib/planning/feed-service";
import { listReports } from "@/lib/report/service";
import { prisma } from "@/lib/prisma";
import { vapidKeys } from "@/lib/push/service";
import { settingsGroups } from "@/lib/settings/sections";
import { optional } from "@/lib/settings/optional";
import { readPrefs } from "@/lib/rules/prefs";
import { PROGRESS_PHOTO_CEILING, PROGRESS_PHOTO_DEFAULTS } from "@/lib/recovery/body-measures";
import { ProgressPhotoSettings } from "@/components/settings/progress-photo-settings";
import { auditIntegrity, recentEvents } from "@/lib/security/audit";
import { totpStatus } from "@/lib/security/totp";

export const metadata = { title: "Ajustes · Atlenza" };

const EVENT_LABEL: Record<string, string> = {
  LOGIN_SUCCESS: "Inicio de sesión",
  LOGIN_FAILED: "Intento de inicio de sesión fallido",
  ACCOUNT_LOCKED: "Cuenta bloqueada por intentos fallidos",
  PASSWORD_CHANGED: "Contraseña cambiada",
  EMAIL_CHANGED: "Email cambiado",
  SESSIONS_REVOKED: "Sesiones cerradas en todos los dispositivos",
  TOTP_ENABLED: "Verificación en dos pasos activada",
  TOTP_DISABLED: "Verificación en dos pasos desactivada",
  RECOVERY_CODE_USED: "Código de recuperación usado",
  DATA_EXPORTED: "Datos exportados",
  AI_CONSENT_CHANGED: "Consentimiento de IA",
  COACH_SCOPES_CHANGED: "Permisos del entrenador cambiados",
  PASSKEY_ADDED: "Llave de acceso añadida",
  PASSKEY_REMOVED: "Llave de acceso quitada",
  PASSKEY_LOGIN: "Inicio de sesión con llave de acceso",
  SHARE_LINK_CREATED: "Enlace para compartir creado",
  DATA_RESTORED: "Exportación restaurada",
  CONSENT_CHANGED: "Consentimiento cambiado",
  PRIVACY_REQUEST: "Ejercicio de derechos",
};

/** "Chrome · Android" a partir del user-agent (solo para que el usuario reconozca el dispositivo). */
function device(ua: string | null): string {
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navegador";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card id={id} className="scroll-mt-20 gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  );
}

export default async function SettingsPage({
  searchParams,
}: PageProps<"/settings">) {
  const user = await pageUser();
  // v1.8 · la administración exige 2FA o una llave de acceso
  const adminOk = user.role === "ADMIN" && (await hasSecondFactor(user.id));
  const { welcome, strava: stravaParam } = await searchParams;
  const todayIso = toIsoDay(today());
  const recoveryPending = await pendingRecoveryConfirmation(user.id);
  // Todo en paralelo: las consultas son independientes (antes seis `await` seguidos sumaban latencia)
  const [
    me,
    thresholds,
    goal,
    asCoach,
    asAthlete,
    customExercises,
    twoFactor,
    events,
    pushDevices,
    feed,
    reports,
    passkeys,
    integrity,
    status,
    demos,
    usage,
    aiView,
    tgStatus,
    stravaSt,
    appleSt,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { athleteProfile: true },
    }),
    prisma.thresholdHistory.findMany({
      where: { userId: user.id },
      orderBy: { effectiveFrom: "desc" },
      take: 5,
    }),
    prisma.nutritionGoal.findFirst({
      where: { userId: user.id },
      orderBy: { effectiveFrom: "desc" },
    }),
    prisma.coachAthlete.findMany({
      where: { coachId: user.id },
      include: { athlete: { select: { name: true, email: true } } },
    }),
    prisma.coachAthlete.findMany({
      where: { athleteId: user.id },
      include: { coach: { select: { name: true, email: true } } },
    }),
    prisma.exercise.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      take: 200,
      select: { id: true, name: true },
    }),
    totpStatus(user.id),
    optional("actividad", () => recentEvents(user.id, 15), []),
    prisma.pushSubscription.count({ where: { userId: user.id } }),
    optional("calendario", () => feedStatus(user.id), {
      active: false,
      createdAt: null,
      lastUsedAt: null,
    }),
    optional("informes", () => listReports(user.id), []),
    optional("llaves de acceso", () => listPasskeys(user.id), []),
    auditIntegrity(user.id),
    adminOk
      ? optional("estado del servidor", serverStatus, null)
      : Promise.resolve(null),
    adminOk
      ? optional("cuentas demo", listDemoAccounts, [])
      : Promise.resolve([]),
    optional("uso", () => usageSummary(user.id), {
      top: [],
      total: 0,
      unused: [],
      weeks: 0,
    }),
    optional("IA", () => credentialView(user.id), {
      own: null,
      serverFallback: null,
      local: null,
      localOnlyMissing: false,
    }),
    optional("Telegram", () => telegramStatus(user.id), {
      configured: false,
      linked: false,
      enabled: false,
      linkedAt: null,
      bot: null,
    }),
    optional("Strava", () => stravaStatus(user.id), {
      configured: false,
      connected: false,
      connectedAt: null,
      lastSyncAt: null,
      lastError: null,
      sessions: 0,
    }),
    optional("Apple Fitness", () => appleConnectionState(user.id), { active: false, createdAt: null, lastUsedAt: null, deliveries: EMPTY_DELIVERIES }),
  ]);
  const monday = startOfIsoWeek(today());
  const reportPeriods = [
    {
      key: "week",
      label: "Esta semana",
      from: toIsoDay(monday),
      to: toIsoDay(addDays(monday, 6)),
    },
    {
      key: "last",
      label: "Semana pasada",
      from: toIsoDay(addDays(monday, -7)),
      to: toIsoDay(addDays(monday, -1)),
    },
    {
      key: "4w",
      label: "Últimas 4 semanas",
      from: toIsoDay(addDays(monday, -21)),
      to: toIsoDay(addDays(monday, 6)),
    },
  ];
  const vapid = vapidKeys();
  const p = me.athleteProfile;
  const prefs = readPrefs(p?.prefs);
  // v3.0 G (V3-D01) · Destinos posibles de la barra móvil y la sugerida por el uso
  const barCandidates = buildNav({ hidden: prefs.hiddenModules, role: user.role }).candidates.map(({ href, label }) => ({ href, label }));
  const barSuggested = suggestBar(prefs.usageStats ? await usageByPath(user.id) : [], barCandidates.map((c) => c.href));
  const isDemo = Boolean(me.demoExpiresAt);
  const aiFallbackName =
    aiView.own?.label ??
    (aiView.serverFallback ? "Google Gemini" : "la IA que configures");
  // L1 · Aviso veraz: con LOCAL_AI_ONLY solo recibe datos el servidor local; sin ella, el local va primero y el resto es respaldo.
  const aiProviderName = aiView.local ? aiView.local.label : aiFallbackName;
  const aiPrivacyText = aiView.local?.only
    ? `Tus datos solo van a ${aiView.local.label} si lo permites. Ningún proveedor externo (Google, OpenAI, Anthropic…) los recibe, aunque haya claves guardadas.`
    : aiView.localOnlyMissing
      ? "Solo IA local activada, pero falta el servidor: la IA no está disponible y ningún dato sale de este servidor."
      : aiView.local
        ? `Tus datos solo van a ${aiView.local.label} si lo permites; si no responde, a ${aiView.own || aiView.serverFallback ? aiFallbackName : "ninguna otra IA"}.`
        : `Tus datos solo van a ${aiProviderName} si lo permites.`;

  return (
    <>
      <PageHeader title="Ajustes" />
      {welcome ? (
        <p role="status" className="mb-4 rounded-md border p-3 text-sm">
          ¡Bienvenido/a! Completa tu perfil y tus umbrales: con ellos el TSS se
          calcula a partir de tu FC y tus ritmos.{" "}
          <Link href="/welcome" className="font-medium underline">
            Empezar con la guía de 3 pasos
          </Link>
        </p>
      ) : null}
      <nav
        aria-label="Secciones de Ajustes"
        className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {settingsGroups(user.role).map((g) => (
          <a
            key={g.id}
            href={`#g-${g.id}`}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm"
          >
            {g.label}
          </a>
        ))}
      </nav>
      <section
        id="g-entreno"
        aria-labelledby="h-entreno"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-entreno" className="mb-3 text-lg font-semibold">
          Perfil y entreno
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section id="perfil" title="Perfil">
            <ProfileForm
              initial={{
                name: me.name ?? "",
                sex: p?.sex ?? null,
                birthDate: p?.birthDate ? toIsoDay(p.birthDate) : null,
                heightCm: p?.heightCm ?? null,
                bodyWeightKg: p?.bodyWeightKg ?? null,
                primaryDiscipline: p?.primaryDiscipline ?? null,
                primaryEvent: p?.primaryEvent ?? null,
                disciplines: p?.disciplines ?? [],
                ctlTimeConstant: p?.ctlTimeConstant ?? 42,
                atlTimeConstant: p?.atlTimeConstant ?? 7,
              }}
            />
          </Section>
          <Section
            id="umbrales"
            title="Umbrales fisiológicos"
            description="Se guardan con fecha: cada sesión usa los vigentes en su día."
          >
            <ThresholdForm today={todayIso} />
            {thresholds.length ? (
              <div className="overflow-x-auto">
                <table className="mt-4 w-full text-xs tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="text-left font-normal">Desde</th>
                      <th className="text-right font-normal">FCmáx</th>
                      <th className="text-right font-normal">Reposo</th>
                      <th className="text-right font-normal">LTHR</th>
                      <th className="text-right font-normal">Ritmo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {thresholds.map((t) => (
                      <tr key={t.id}>
                        <td>
                          {formatDate(t.effectiveFrom, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="text-right">{t.hrMax ?? "—"}</td>
                        <td className="text-right">{t.hrRest ?? "—"}</td>
                        <td className="text-right">{t.lthr ?? "—"}</td>
                        <td className="text-right">
                          {t.thresholdPaceSecPerKm
                            ? formatDuration(t.thresholdPaceSecPerKm)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <RecomputeTssButton />
          </Section>
          <Section
            id="mis-reglas"
            title="Mis reglas"
            description="Redondeo de los kg, semáforo del día y tendencias. Los avisos son reglas propias, sin valores por defecto: se editan en «Mis reglas de aviso». Son pautas de prudencia, no diagnósticos."
          >
            <a href="/settings/reglas" className="mb-3 inline-flex min-h-11 items-center text-sm underline underline-offset-2">
              Mis reglas de aviso (crear, activar, importar y exportar)
            </a>
            <RulesForm
              initial={{
                kgStep: prefs.kgStep,
                rmTestThreshold: prefs.rmTestThreshold,
                rmRound: prefs.rmRound,
                rmTestWeeks: prefs.rmTestWeeks,
                sleepTargetH: prefs.sleepTargetH,
                vbtMvt: prefs.vbtMvt,
                vbtLossMax: prefs.vbtLossMax,
                autoregMaxPct: prefs.autoregMaxPct,
                taperDays: prefs.taperDays,
                taperPct: prefs.taperPct,
                lightReadinessAmber: prefs.lightReadinessAmber,
                lightReadinessRed: prefs.lightReadinessRed,
                lightHooperAmber: prefs.lightHooperAmber,
                lightHooperRed: prefs.lightHooperRed,
                lightPainRed: prefs.lightPainRed,
                lightZoneAmber: prefs.lightZoneAmber,
                trendMonths: prefs.trendMonths,
                trendSleepDropH: prefs.trendSleepDropH,
                trendHrvDropPct: prefs.trendHrvDropPct,
                trendLoadRisePct: prefs.trendLoadRisePct,
                trendPainDaysRise: prefs.trendPainDaysRise,
              }}
            />
          </Section>
          <Section id="nutricion" title="Objetivo nutricional diario">
            <div className="grid gap-6">
              <NutritionGoalForm today={todayIso} initial={goal} />
              <MacroRulesForm
                initial={prefs.macroRules}
                thresholds={{ longRunMinKm: prefs.longRunMinKm, longRunMinMin: prefs.longRunMinMin, highLoadRpe: prefs.highLoadRpe }}
                legacy={{ throwG: prefs.carbsThrowDayG, heavyG: prefs.carbsHeavyDayG, restG: prefs.carbsRestDayG }}
              />
              <HydrationForm
                initial={{
                  waterMlPerKg: prefs.waterMlPerKg,
                  waterSessionExtraMl: prefs.waterSessionExtraMl,
                  waterHotExtraMl: prefs.waterHotExtraMl,
                  hotTempC: prefs.hotTempC,
                }}
              />
            </div>
          </Section>
          <Section
            id="ejercicios"
            title="Mis ejercicios"
            description="Se suman al catálogo global en el registro de fuerza."
          >
            <CustomExerciseForm />
            {customExercises.length ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {customExercises.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-full border px-3 py-1 text-xs"
                  >
                    {e.name}
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
          <Section
            id="pista"
            title="Mi pista"
            description="Para guardar el tiempo (temperatura, viento, lluvia) de tus sesiones técnicas y el calor del día. Solo se envían las coordenadas a Open-Meteo."
          >
            <TrackForm initial={prefs.track} />
          </Section>
          <Section
            id="fotos-progreso"
            title="Fotos de progreso"
            description="Fotos del domingo: cifradas y solo para ti (nunca a la entrenadora). Elige cuánto ocupa cada una y cuántas por domingo."
          >
            <ProgressPhotoSettings initial={prefs.progressPhotos} defaults={PROGRESS_PHOTO_DEFAULTS} ceiling={PROGRESS_PHOTO_CEILING} />
          </Section>
        </div>
      </section>
      <section
        id="g-entrenadora"
        aria-labelledby="h-entrenadora"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-entrenadora" className="mb-3 text-lg font-semibold">
          Entrenadora
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            id="entrenadora"
            title="Entrenador / atletas"
            description="El entrenador solo ve datos deportivos; nunca finanzas, nutrición ni estudio."
          >
            {recoveryPending ? <RecoveryConsentNotice /> : null}
            <CoachLinks
              isCoach={user.role === "COACH" || user.role === "ADMIN"}
              asCoach={asCoach.map((l) => ({
                id: l.id,
                status: l.status,
                canPlan: l.canPlan,
                scopes: l.scopes,
                other: l.athlete,
              }))}
              asAthlete={asAthlete.map((l) => ({
                id: l.id,
                status: l.status,
                canPlan: l.canPlan,
                scopes: l.scopes,
                other: l.coach,
              }))}
            />
            {(user.role === "COACH" || user.role === "ADMIN") &&
            asCoach.some((l) => l.status === "ACTIVE") ? (
              <Link
                href="/coach"
                className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4"
              >
                Ver y comentar las sesiones de tus atletas
              </Link>
            ) : null}
          </Section>
          <Section
            id="informe"
            title="Informe para la entrenadora"
            description="Un enlace de solo lectura para quien no usa Atlenza."
          >
            <CoachReport
              periods={reportPeriods}
              active={reports.map((r) => ({
                id: r.id,
                from: toIsoDay(r.from),
                to: toIsoDay(r.to),
                includeInjuries: r.includeInjuries,
                expiresAt: toIsoDay(r.expiresAt),
              }))}
            />
          </Section>
        </div>
      </section>
      <section
        id="g-avisos"
        aria-labelledby="h-avisos"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-avisos" className="mb-3 text-lg font-semibold">
          Avisos y app
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            id="notificaciones"
            title="Notificaciones"
            description="Avisos en el móvil (y en Telegram, si lo vinculas) aunque la app esté cerrada."
          >
            <div className="grid gap-6">
              <PushSettings
                configured={vapid != null}
                publicKey={vapid?.publicKey ?? null}
                devices={pushDevices}
              />
              <TelegramSettings
                status={{
                  ...tgStatus,
                  linkedAt: tgStatus.linkedAt?.toISOString() ?? null,
                }}
              />
              {vapid ? (
                <ReminderSettings
                  initial={{
                    remindTomorrowHour: prefs.remindTomorrowHour,
                    remindMondayCheck: prefs.remindMondayCheck,
                    remindWeigh: prefs.remindWeigh,
                  }}
                />
              ) : null}
              <QuietHoursSettings
                quietHours={prefs.quietHours}
                weeklyReviewPush={prefs.weeklyReviewPush}
              />
            </div>
          </Section>
          <Section
            id="modulos"
            title="Módulos"
            description="Oculta lo que no usas: desaparece de la navegación y del panel. Tus datos no se tocan."
          >
            <ModulesSettings hidden={prefs.hiddenModules} />
          </Section>
          <Section
            id="barra"
            title="Barra inferior (móvil)"
            description="Elige los 3 destinos que quieres a un toque, además de Inicio y «Más». Sin elegir, se sugieren por lo que más abres."
          >
            <MobileBarSettings key={(prefs.mobileBar ?? barSuggested).join()} chosen={prefs.mobileBar} suggested={barSuggested} candidates={barCandidates} />
          </Section>
          <Section
            id="accesibilidad"
            title="Accesibilidad"
            description="Tamaño de letra y contraste."
          >
            <AccessibilitySettings
              fontScale={prefs.fontScale}
              highContrast={prefs.highContrast}
            />
          </Section>
          <Section
            id="uso"
            title="Lo que más y menos usas"
            description="Solo se cuenta cuántas veces abres cada página, en tu servidor. Nada sale de aquí."
          >
            <UsageSettings enabled={prefs.usageStats} summary={usage} />
          </Section>
          <Section
            id="calendario"
            title="Calendario en el móvil"
            description="Suscríbete a tus entrenos y competiciones (.ics de solo lectura)."
          >
            <CalendarFeedSettings
              active={feed.active}
              lastUsedAt={feed.lastUsedAt}
              study={prefs.icsStudy}
            />
          </Section>
        </div>
      </section>
      <section
        id="g-conexiones"
        aria-labelledby="h-conexiones"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-conexiones" className="mb-3 text-lg font-semibold">
          Conexiones e IA
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            id="strava"
            title="Strava"
            description="Importa tus actividades de Strava (carrera, bici, natación…) como sesiones."
          >
            <StravaSettings
              status={{
                ...stravaSt,
                connectedAt: stravaSt.connectedAt?.toISOString() ?? null,
                lastSyncAt: stravaSt.lastSyncAt?.toISOString() ?? null,
              }}
              result={typeof stravaParam === "string" ? stravaParam : undefined}
            />
          </Section>
          <Section
            id="apple-fitness"
            title="Apple Fitness"
            description="Recibe los entrenos de tu Apple Watch desde un Atajo de iOS y revísalos antes de añadirlos."
          >
            <AppleFitnessSettings initial={appleSt} baseUrl={(env().AUTH_URL ?? "").replace(/\/$/, "")} />
            <details className="mt-3 rounded-md border p-3 text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-medium">Glucosa: unidad y rango</summary>
              <div className="mt-2">
                <GlucoseForm initial={{ unit: prefs.glucoseUnit, target: prefs.glucoseTarget }} />
              </div>
            </details>
          </Section>
          <Section
            id="ia"
            title="IA"
            description="Usa tu propia IA: Google, OpenAI o compatible, Anthropic o un modelo local. Sin tu permiso no se envía nada."
          >
            {isDemo ? (
              <p className="text-sm text-muted-foreground">
                Las cuentas de demostración no pueden configurar una IA propia.
              </p>
            ) : (
              <AiProviderSettings
                view={{
                  ...aiView,
                  own: aiView.own
                    ? {
                        ...aiView.own,
                        verifiedAt:
                          aiView.own.verifiedAt?.toISOString() ?? null,
                      }
                    : null,
                }}
                presets={Object.values(OPENAI_PRESETS)}
                locals={localBaseUrls()}
                defaults={DEFAULT_MODELS}
              />
            )}
          </Section>
          <Section
            id="privacidad"
            title="Privacidad e IA"
            description={aiPrivacyText}
          >
            <AiConsentToggle
              initial={me.aiConsentAt != null}
              configured={!aiView.localOnlyMissing && Boolean(aiView.local ?? aiView.own ?? aiView.serverFallback)}
              provider={aiProviderName}
            />
            <Link
              href="/settings/privacy"
              className="mt-3 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
            >
              Privacidad y derechos (consentimientos, limitar el tratamiento,
              plazos)
            </Link>
          </Section>
        </div>
      </section>
      <section
        id="g-cuenta"
        aria-labelledby="h-cuenta"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-cuenta" className="mb-3 text-lg font-semibold">
          Cuenta y seguridad
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            id="seguridad"
            title="Seguridad"
            description="Cambiar la contraseña o el email cierra la sesión en todos tus dispositivos."
          >
            <div className="grid gap-6">
              <ChangePasswordForm />
              <ChangeEmailForm email={me.email} />
              <SignOutEverywhere />
            </div>
          </Section>
          <Section
            id="llaves"
            title="Llaves de acceso"
            description="Entrar sin contraseña con la huella o la cara (passkeys)."
          >
            <PasskeySettings
              passkeys={passkeys.map((p) => ({
                ...p,
                createdAt: p.createdAt.toISOString(),
                lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
              }))}
            />
          </Section>
          <Section
            id="dos-pasos"
            title="Verificación en dos pasos"
            description="Un código de tu móvil además de la contraseña."
          >
            <TwoFactorSettings
              initial={{
                ...twoFactor,
                enabledAt: twoFactor.enabledAt?.toISOString() ?? null,
              }}
            />
          </Section>
          <Section
            id="actividad"
            title="Actividad reciente"
            description="Si ves algo que no reconoces, cambia la contraseña y cierra las sesiones."
          >
            {events.length ? (
              <ul className="grid gap-2 text-sm">
                {events.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-start justify-between gap-3 border-b pb-2 last:border-0"
                  >
                    <div className="min-w-0">
                      <p
                        className={
                          e.type === "LOGIN_FAILED" ||
                          e.type === "ACCOUNT_LOCKED"
                            ? "font-medium text-destructive"
                            : "font-medium"
                        }
                      >
                        {EVENT_LABEL[e.type] ?? e.type}
                        {e.detail ? (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            · {e.detail}
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[e.ip, device(e.userAgent)]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <time
                      className="shrink-0 text-xs text-muted-foreground tabular-nums"
                      dateTime={e.createdAt.toISOString()}
                    >
                      {formatDateTime(e.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sin actividad registrada todavía.
              </p>
            )}
            <p
              role="status"
              aria-label="Integridad del registro"
              className={
                integrity.ok
                  ? "mt-3 text-xs text-muted-foreground"
                  : "mt-3 text-sm font-medium text-destructive"
              }
            >
              {integrity.ok
                ? `Registro íntegro: ${integrity.checked} eventos encadenados sin cambios.`
                : `El registro de actividad se ha alterado (${integrity.reason}). Alguien ha tocado la base de datos: sigue el plan de incidentes.`}
            </p>
          </Section>
          <Section
            id="entreno-sola"
            title="Entreno sola, con aviso"
            description="Si no marcas «llegué» a tiempo, tus contactos de confianza reciben un aviso."
          >
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/safety">Abrir Entreno sola</Link>
            </Button>
          </Section>
        </div>
      </section>
      <section
        id="g-datos"
        aria-labelledby="h-datos"
        className="mb-8 scroll-mt-20"
      >
        <h2 id="h-datos" className="mb-3 text-lg font-semibold">
          Tus datos
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            id="papelera"
            title="Papelera"
            description="Sesiones, comidas y movimientos borrados en los últimos 7 días."
          >
            <Link
              href="/settings/trash"
              className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
            >
              Abrir la papelera
            </Link>
          </Section>
          <Section
            id="datos"
            title="Tus datos"
            description="Exporta por módulos (JSON o CSV) o elimina tu cuenta."
          >
            <div className="grid gap-6">
              <div className="grid gap-2">
                <Button asChild variant="outline">
                  <a href="/settings/privacy#exportar">Exportar mis datos (JSON)</a>
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href="/api/export/training" download>
                      Entrenos (CSV)
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="/api/export/finance" download>
                      Finanzas (CSV)
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="/api/export/recovery" download>
                      Recuperación (CSV)
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="/api/export/nutrition" download>
                      Comidas (CSV)
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="/api/export/study" download>
                      Estudio (CSV)
                    </a>
                  </Button>
                </div>
              </div>
              <div className="grid gap-2">
                <p className="text-sm font-medium">Restaurar una copia</p>
                <RestoreForm />
              </div>
              <DeleteAccountForm />
            </div>
          </Section>
          <Section
            id="acerca"
            title="Acerca de"
            description="Autoría, licencia y datos de terceros."
          >
            <Link
              href="/about"
              className="inline-flex min-h-11 items-center text-sm underline underline-offset-2"
            >
              Atlenza · © 2026 David Ornelas Luna · uso no comercial · licencia y atribuciones
            </Link>
          </Section>
        </div>
      </section>
      {user.role === "ADMIN" ? (
        <section
          id="g-admin"
          aria-labelledby="h-admin"
          className="mb-8 scroll-mt-20"
        >
          <h2 id="h-admin" className="mb-3 text-lg font-semibold">
            Administración
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {user.role === "ADMIN" && !adminOk ? (
              <Section
                id="servidor"
                title="Estado del servidor"
                description="Solo administración."
              >
                <p role="alert" className="text-sm">
                  Para administrar el servidor activa antes la{" "}
                  <strong>verificación en dos pasos</strong> o añade una{" "}
                  <strong>llave de acceso</strong> (más arriba, en esta página).
                  Con solo la contraseña, la administración queda bloqueada.
                </p>
              </Section>
            ) : null}
            {status ? (
              <Section
                id="servidor"
                title="Estado del servidor"
                description="Solo administración. Míralo después de cada actualización."
              >
                <ServerStatusView s={status} />
                <RotateKeys />
                <IntegrityCheck />
                <DemoAccounts
                  accounts={demos.map((d) => ({
                    id: d.id,
                    email: d.email,
                    demoAudience: d.demoAudience,
                    demoExpiresAt: d.demoExpiresAt!.toISOString(),
                  }))}
                />
              </Section>
            ) : null}
            {me.role === "ADMIN" ? (
              <Section
                id="administracion"
                title="Administración"
                description="Invitar personas, suspender cuentas y enlaces de contraseña nueva."
              >
                <Link
                  href="/admin"
                  className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2"
                >
                  Abrir el panel de administración
                </Link>
              </Section>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}
