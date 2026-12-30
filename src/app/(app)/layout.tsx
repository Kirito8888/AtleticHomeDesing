import { AppNav } from "@/components/layout/app-nav";
import { ConnectionBanner } from "@/components/offline/connection-banner";
import { OutboxSync } from "@/components/offline/outbox-sync";
import { DisplayPrefs, UsageBeacon } from "@/components/layout/display-prefs";
import { FocusGuard } from "@/components/layout/focus-guard";
import { pageUser } from "@/lib/auth/page";
import { NotificationBell } from "@/components/layout/notification-bell";
import { unreadCount } from "@/lib/push/inbox";
import { AppBadge } from "@/components/layout/app-badge";
import { getPrefs } from "@/lib/rules/prefs-service";
import { AuthorshipFooter } from "@/components/legal/authorship-footer";
import { HealthConsentHost } from "@/components/privacy/health-consent";
import { CONSENT_TEXT } from "@/lib/privacy/service";
import { TermsGate } from "@/components/legal/terms-gate";
import Link from "next/link";
import { SecondFactorGate } from "@/components/settings/second-factor-gate";
import { staffGate } from "@/lib/auth/staff-gate";
import { hasAcceptedTerms, TERMS_VERSION } from "@/lib/auth/access";
import { usageByPath } from "@/lib/admin/usage";
import { buildNav, suggestBar } from "@/components/layout/nav-items";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await pageUser();
  // v1.9 · Uso solo con las condiciones aceptadas (versión vigente). También la administración: las escrituras de la API ya exigen las condiciones (`requireUser`), así que sin la pantalla una ADMIN recibía 403 `terms_required` sin poder aceptarlas.
  if (!user.email?.endsWith("@demo.lifeos.invalid") && !(await hasAcceptedTerms(user.id))) {
    return (
      <main id="main" className="mx-auto w-full max-w-5xl px-4">
        <TermsGate version={TERMS_VERSION} health={CONSENT_TEXT.HEALTH} />
        <AuthorshipFooter />
      </main>
    );
  }
  // v3.0 D (V3-S01) · ADMIN/COACH sin 2FA: en gracia, aviso; pasada la gracia, solo la pantalla para activarla
  const staff = await staffGate(user);
  if (staff.kind === "blocked") return <SecondFactorGate userId={user.id} />;
  const [prefs, unread] = await Promise.all([getPrefs(user.id), unreadCount(user.id)]);
  // v3.0 G (V3-D01) · Barra móvil: la elegida en Ajustes o, si no hay, la sugerida por el uso (solo con el uso activado)
  const bar =
    prefs.mobileBar ??
    (prefs.usageStats ? suggestBar(await usageByPath(user.id), buildNav({ hidden: prefs.hiddenModules, role: user.role }).candidates.map((i) => i.href)) : null);
  return (
    <div className="min-h-dvh md:pl-56">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Saltar al contenido
      </a>
      <DisplayPrefs fontScale={prefs.fontScale} highContrast={prefs.highContrast} />
      <UsageBeacon enabled={prefs.usageStats} />
      <FocusGuard />
      <AppNav userName={user.name ?? user.email} hidden={prefs.hiddenModules} role={user.role} bar={bar} bell={<NotificationBell unread={unread} />} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl px-4 pt-4 pb-24 outline-none sm:px-6 md:pb-10">
        <OutboxSync owner={user.id} />
        <AppBadge count={unread} />
        <HealthConsentHost text={CONSENT_TEXT.HEALTH.text} version={CONSENT_TEXT.HEALTH.version} />
        <ConnectionBanner />
        {/* v1.7 · el dominio reservado .invalid identifica las cuentas demo sin otra consulta */}
        {user.email?.endsWith("@demo.lifeos.invalid") ? (
          <p role="status" className="mb-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs">
            Cuenta de demostración: datos inventados que se borran solos a los 30 días.
          </p>
        ) : null}
        {staff.kind === "grace" ? (
          <p role="status" className="mb-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs">
            Tu cuenta necesitará verificación en dos pasos{staff.from ? ` desde el ${staff.from.split("-").reverse().join("/")}${staff.daysLeft != null ? ` (quedan ${staff.daysLeft} días)` : ""}` : ""}.{" "}
            <Link href="/settings#dos-pasos" className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">
              Actívala en Ajustes
            </Link>
          </p>
        ) : null}
        {children}
        <AuthorshipFooter />
      </main>
    </div>
  );
}
