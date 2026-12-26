"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";

/** v1.9 · Antes de usar la app hay que aceptar la versión vigente de las condiciones (con su enlace). */
export function TermsGate({ version, health }: { version: string; health: { version: string; text: string } }) {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [healthOk, setHealthOk] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <section className="mx-auto grid max-w-lg gap-4 py-10 text-sm" aria-labelledby="terms-h">
      <h1 id="terms-h" className="text-xl font-semibold">
        Condiciones de uso de Atlenza
      </h1>
      <p>
        {AUTHORSHIP_NOTICE}. Para seguir, lee y acepta las condiciones de uso (versión {version}) y la política de privacidad. Debes tener 14 años o más.
      </p>
      <p className="flex flex-wrap gap-x-4">
        <a href="/legal/condiciones" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Condiciones de uso
        </a>
        <a href="/legal/privacidad" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Política de privacidad
        </a>
      </p>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 size-4" checked={ok} onChange={() => setOk(!ok)} />
        He leído y acepto las condiciones de uso y la política de privacidad.
      </label>
      <fieldset className="grid gap-2 rounded-md border p-3" data-testid="terms-health">
        <legend className="px-1 font-medium">Datos de salud (opcional)</legend>
        <p className="text-xs text-muted-foreground">{health.text}</p>
        <label className="flex min-h-11 items-start gap-2 py-2">
          <input type="checkbox" name="health" className="mt-0.5 size-4" checked={healthOk} onChange={() => setHealthOk(!healthOk)} />
          Doy mi consentimiento para que se guarden mis datos de salud.
        </label>
        <p className="text-xs text-muted-foreground">Si ya tenías datos de salud guardados y no lo marcas, no se añade nada nuevo. Lo que hay sigue ahí hasta que lo borres en Ajustes → Privacidad y derechos.</p>
      </fieldset>
      <Button
        type="button"
        disabled={!ok || busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/api/account/terms", { method: "POST" });
            if (healthOk) await api("/api/account/health-consent", { body: { accept: true, version: health.version } });
            router.refresh();
          } catch (e) {
            toast.error((e as Error).message);
            setBusy(false);
          }
        }}
        className="justify-self-start"
      >
        Aceptar y continuar
      </Button>
    </section>
  );
}
