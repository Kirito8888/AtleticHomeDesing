"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { api } from "@/lib/client-api";
import { askHealthConsent, onHealthConsentAsked, settleHealthConsent } from "@/lib/privacy/health-consent-client";

const URL = "/api/account/health-consent";

/** Montada una vez en el layout: sale al ir a guardar el primer dato de salud. La casilla nunca nace marcada. */
export function HealthConsentHost({ text, version }: { text: string; version: string }) {
  const [open, setOpen] = useState(false);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(
    () =>
      onHealthConsentAsked((o) => {
        setOk(false);
        setOpen(o);
      }),
    [],
  );
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && settleHealthConsent(false)}>
      <AlertDialogContent data-testid="health-consent" className="max-h-[85dvh] overflow-y-auto">
        <AlertDialogTitle>Tus datos de salud</AlertDialogTitle>
        <AlertDialogDescription>{text}</AlertDialogDescription>
        <label className="flex min-h-11 items-start gap-2 py-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          <span>Doy mi consentimiento para que se guarden mis datos de salud.</span>
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => settleHealthConsent(false)}>
            Ahora no
          </Button>
          <Button
            type="button"
            className="h-11"
            disabled={!ok || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api(URL, { body: { accept: true, version } });
                settleHealthConsent(true);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Aceptar y guardar
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Aviso en Recuperación y botón de Ajustes → Privacidad para darlo sin esperar al primer dato (p. ej. antes de conectar el reloj). */
export function GiveHealthConsent({ label = "Leer y decidir" }: { label?: string }) {
  const router = useRouter();
  return (
    <Button type="button" variant="outline" className="h-11 justify-self-start" onClick={async () => (await askHealthConsent()) && router.refresh()}>
      {label}
    </Button>
  );
}

/** Retirar = dejar de guardar y borrar lo que hay. */
export function WithdrawHealthConsent() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 justify-self-start"
      disabled={busy}
      onClick={async () => {
        const sure = await confirmDialog({
          title: "¿Retirar el consentimiento y borrar tu salud?",
          description: "Se borran para siempre recuperación, lesiones, dolor, ciclo, medidas, fotos, composición corporal, biometría, alergias, suplementos y citas, y las molestias de tus sesiones. Entrenos y comidas se quedan. No va a la papelera: si quieres una copia, expórtala antes.",
          confirmLabel: "Retirar y borrar",
          destructive: true,
        });
        if (!sure) return;
        setBusy(true);
        try {
          await api(URL, { method: "DELETE", body: { confirm: "BORRAR" } });
          toast.success("Consentimiento retirado y datos de salud borrados");
          router.refresh();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      Retirar y borrar mis datos de salud
    </Button>
  );
}
