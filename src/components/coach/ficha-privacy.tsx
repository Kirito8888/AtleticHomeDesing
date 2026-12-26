"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { deleteConfirmOk } from "@/lib/managed/rules";

/** v3.11 E11 · Derechos de la atleta sobre su ficha, que atiende la entrenadora: descargar, limitar y borrar de verdad. */
export function FichaPrivacy({ id, alias, restricted }: { id: string; alias: string; restricted: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const link = "inline-flex min-h-11 items-center justify-center rounded-md border px-3 font-medium hover:bg-accent";
  return (
    <div className="grid gap-4 text-sm">
      <p>
        <a href="/legal/fichas" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-2">Hoja informativa para la atleta</a> (imprímela o envíale el enlace).
      </p>
      <section aria-label="Descargar los datos" className="grid gap-2">
        <h3 className="font-medium">Descargar sus datos</h3>
        <p className="text-xs text-muted-foreground">Para atender una petición de acceso o portabilidad (arts. 15 y 20). El JSON lleva la ficha entera, incluidas tus notas de la ficha; los CSV, para una hoja de cálculo.</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <a className={link} href={`/api/coach/athletes/${id}/export`} download data-testid="ficha-export-json">Ficha (JSON)</a>
          <a className={link} href={`/api/export/training?fichaId=${id}`} download data-testid="ficha-export-training">Sesiones (CSV)</a>
          <a className={link} href={`/api/export/plan?fichaId=${id}`} download data-testid="ficha-export-plan">Plan (CSV)</a>
        </div>
      </section>
      <section aria-label="Limitar el tratamiento" className="grid gap-2">
        <h3 className="font-medium">Limitar el tratamiento</h3>
        <p className="text-xs text-muted-foreground">Art. 18: los datos se conservan, pero no puedes planificar ni ver su plan, y sus enlaces dejan de funcionar mientras dure.</p>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          className="h-11"
          data-testid="ficha-restrict"
          onClick={() =>
            void run(async () => {
              await api(`/api/coach/athletes/${id}/restriction`, { method: "PUT", body: { on: !restricted } });
              toast.success(restricted ? "Limitación levantada" : "Tratamiento limitado");
              router.refresh();
            })
          }
        >
          {restricted ? "Levantar la limitación" : "Limitar el tratamiento"}
        </Button>
      </section>
      <form
        aria-label="Borrar la ficha"
        className="grid gap-2 rounded-md border border-destructive/40 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api(`/api/coach/athletes/${id}`, { method: "DELETE", body: { confirm: typed } });
            toast.success("Ficha borrada");
            router.replace("/coach/athletes");
            router.refresh();
          });
        }}
      >
        <h3 className="font-medium">Borrar la ficha</h3>
        <p className="text-xs text-muted-foreground">Borra la ficha, su plan, sus sesiones y sus menús. No va a la papelera y no se puede deshacer; de las copias de seguridad desaparece al rotar.</p>
        <label className="grid gap-1">
          <span>Escribe «{alias}» para confirmar</span>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="h-11" data-testid="ficha-delete-confirm" />
        </label>
        <Button type="submit" variant="outline" disabled={busy || !deleteConfirmOk(alias, typed)} className="h-11" data-testid="ficha-delete">
          Borrar para siempre
        </Button>
      </form>
    </div>
  );
}
