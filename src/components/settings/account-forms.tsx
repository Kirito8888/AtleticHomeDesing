"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/constants";
import { api } from "@/lib/client-api";
import { confirmDialog } from "@/components/ui/confirm-dialog";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * Tras invalidar la sesión (sessionVersion++ o cuenta borrada) el servidor ya no
 * la acepta: una server action de signOut la interceptaría el proxy. Basta con
 * navegar al login con recarga completa, que además vacía la caché del router
 * con páginas privadas (router.push la conservaría).
 */
// eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa intencionada
const backToLogin = () => window.location.assign("/login");

/** Ejecuta una operación de cuenta; si invalida las sesiones, vuelve al login. */
function useAccountAction() {
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async (url: string, method: string, body: unknown, ok: string) => {
      setBusy(true);
      try {
        const res = await api<{ signedOut?: boolean }>(url, { method, body });
        toast.success(ok);
        if (res.signedOut) backToLogin();
        return true;
      } catch (e) {
        toast.error((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}

export function ChangePasswordForm() {
  const { busy, run } = useAccountAction();
  return (
    <form
      method="post"
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (str(f, "newPassword") !== str(f, "confirmPassword")) {
          toast.error("Las contraseñas nuevas no coinciden");
          return;
        }
        await run(
          "/api/account/password",
          "POST",
          { currentPassword: str(f, "currentPassword"), newPassword: str(f, "newPassword") },
          "Contraseña cambiada. Vuelve a entrar.",
        );
      }}
    >
      <Field label="Contraseña actual" htmlFor="pw-current">
        <Input id="pw-current" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="Nueva contraseña" htmlFor="pw-new" hint={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}>
        <Input id="pw-new" name="newPassword" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
      </Field>
      <Field label="Repite la nueva contraseña" htmlFor="pw-confirm">
        <Input id="pw-confirm" name="confirmPassword" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
      </Field>
      <Button type="submit" disabled={busy}>
        Cambiar contraseña
      </Button>
    </form>
  );
}

export function ChangeEmailForm({ email }: { email: string }) {
  const { busy, run } = useAccountAction();
  async function withPasskey(form: HTMLFormElement) {
    const f = new FormData(form);
    try {
      const res = await fetch("/api/account/reauth-options", { method: "POST" });
      if (!res.ok) throw new Error("No se pudo confirmar tu identidad");
      const { challengeId, options } = await res.json();
      const response = await startAuthentication({ optionsJSON: options });
      await run("/api/account/email", "POST", { email: str(f, "email"), currentPassword: str(f, "currentPassword"), passkey: { challengeId, response } }, "Email cambiado. Entra con el nuevo.");
    } catch {
      toast.error("No se pudo confirmar tu identidad");
    }
  }
  return (
    <form
      method="post"
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        await run(
          "/api/account/email",
          "POST",
          { email: str(f, "email"), currentPassword: str(f, "currentPassword"), code: str(f, "code") || undefined },
          "Email cambiado. Entra con el nuevo.",
        );
      }}
    >
      <Field label="Nuevo email" htmlFor="email-new">
        <Input id="email-new" name="email" type="email" autoComplete="email" defaultValue={email} required />
      </Field>
      <Field label="Contraseña actual" htmlFor="email-pw">
        <Input id="email-pw" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="Código de dos pasos" htmlFor="email-code" hint="Solo si tienes la verificación en dos pasos activada: código de la app o de recuperación.">
        <Input id="email-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={20} />
      </Field>
      <Button type="submit" variant="outline" disabled={busy}>
        Cambiar email
      </Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={(e) => void withPasskey(e.currentTarget.form!)}>
        Confirmar con llave de acceso
      </Button>
    </form>
  );
}

export function SignOutEverywhere() {
  const { busy, run } = useAccountAction();
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        if ((await confirmDialog({ title: "¿Cerrar la sesión en todos tus dispositivos?", description: "Incluido este.", confirmLabel: "Cerrar sesiones" }))) {
          void run("/api/account/sessions", "DELETE", undefined, "Sesiones cerradas");
        }
      }}
    >
      Cerrar sesión en todos los dispositivos
    </Button>
  );
}

export function AiConsentToggle({ initial, configured, provider }: { initial: boolean; configured: boolean; provider: string }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="ai-consent" className="font-medium">
          Permitir enviar datos a {provider}
        </label>
        <Switch
          id="ai-consent"
          checked={enabled}
          disabled={busy}
          onCheckedChange={async (value) => {
            setBusy(true);
            try {
              await api("/api/account/ai-consent", { method: "PUT", body: { enabled: value } });
              setEnabled(value);
              toast.success(value ? "IA activada" : "IA desactivada");
              router.refresh();
            } catch (e) {
              toast.error((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>Apuntes: el texto de los documentos que subas y tus preguntas al tutor.</li>
        <li>Coach semanal (se genera solo cada semana): carga, sesiones y competiciones con sus títulos, ciclos, disciplina, sexo, pasos y, de tu recuperación (datos de salud), sueño, VFC, FC en reposo, agujetas y readiness. Sin nombre ni email.</li>
        <li>Plan con IA: tus respuestas, incluidas las zonas con molestias que marques. Comidas: las fotos o textos que mandes.</li>
        <li>Transferencia internacional: un proveedor externo puede tratarlos fuera del Espacio Económico Europeo según sus condiciones. Un modelo local de este servidor no saca nada de él.</li>
        <li>Si cambias de proveedor, este permiso se desactiva y tienes que volver a darlo.</li>
        <li>Nunca se envían tu ciclo, salud de la mujer, composición corporal, marcadores propios ni finanzas.</li>
      </ul>
      {!configured ? <p className="text-xs text-muted-foreground">Aún no tienes una IA configurada (sección IA, arriba): no funcionará aunque lo actives.</p> : null}
    </div>
  );
}

export function DeleteAccountForm() {
  const [busy, setBusy] = useState(false);
  return (
    <form
      method="post"
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        try {
          await api("/api/account", { method: "DELETE", body: { password: str(f, "password"), confirm: str(f, "confirm") } });
          toast.success("Cuenta eliminada");
          backToLogin();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-muted-foreground">
        Borra para siempre tu cuenta, entrenos, finanzas, nutrición, apuntes y conversaciones. Descarga antes tus datos si los quieres conservar.
      </p>
      <Field label="Contraseña" htmlFor="del-pw">
        <Input id="del-pw" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Field label='Escribe "ELIMINAR" para confirmar' htmlFor="del-confirm">
        <Input id="del-confirm" name="confirm" autoComplete="off" pattern="ELIMINAR" required />
      </Field>
      <Button type="submit" variant="destructive" disabled={busy}>
        Eliminar mi cuenta
      </Button>
    </form>
  );
}
