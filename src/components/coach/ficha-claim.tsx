"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { CLAIM_DAYS } from "@/lib/managed/claim";

/** v3.13 E10 · Invitar a la atleta a tener cuenta: qué pierde la entrenadora se dice antes de crear el enlace. */
export function FichaClaim({ id, archived, hasNotes, claim }: { id: string; archived: boolean; hasNotes: boolean; claim: { expiresAt: string } | null }) {
  const router = useRouter();
  const [days, setDays] = useState(String(CLAIM_DAYS.default));
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const path = `/api/coach/athletes/${id}/claim`;
  return (
    <div className="grid gap-3 pb-3 text-sm">
      <p>Con un enlace de un solo uso, la atleta crea su cuenta y la ficha pasa a ser suya. Antes de mandarlo, ten en cuenta:</p>
      <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
        <li>Dejas de ver esta ficha: solo verás lo que ella te permita, y puede quitártelo cuando quiera.</li>
        <li>Puede borrar todo el histórico al crear la cuenta. Si necesitas una copia, descárgala antes en «Privacidad».</li>
        <li>
          Las notas de la ficha se borran{hasNotes ? <strong className="text-foreground"> (ahora mismo tienes notas escritas: cópialas si las necesitas)</strong> : null}. Las notas que hayas puesto en sus sesiones sí las leerá.
        </li>
        <li>Las cuotas se quedan en tu resumen con el alias, y ella las verá en su exportación. Si borra su cuenta, se borran.</li>
      </ul>
      {archived ? (
        <p>Ficha archivada: el enlace no funciona mientras lo esté.</p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await api<{ url: string }>(path, { body: { days: Number(days) } });
              setUrl(r.url.startsWith("/") ? `${window.location.origin}${r.url}` : r.url);
            });
          }}
        >
          <label className="grid gap-1">
            Días para usarlo
            <Input type="number" inputMode="numeric" min={1} max={CLAIM_DAYS.max} required value={days} onChange={(e) => setDays(e.target.value)} className="h-11 w-28" />
          </label>
          <Button type="submit" variant="outline" disabled={busy} className="h-11">{claim ? "Crear otro (anula el anterior)" : "Crear enlace para su cuenta"}</Button>
        </form>
      )}
      {url ? (
        <div role="status" data-testid="claim-created" className="grid gap-2 rounded-md border border-primary/40 bg-primary/5 p-3">
          <p>
            Enlace creado. <strong>Cópialo ahora</strong>: no se vuelve a mostrar. Quien lo abra primero se queda con la ficha: mándaselo solo a ella.
          </p>
          <label className="grid gap-1">
            Enlace para la atleta
            <Input readOnly value={url} data-testid="claim-url" onFocus={(e) => e.target.select()} className="h-11" />
          </label>
          <Button
            type="button"
            variant="outline"
            className="h-11 justify-self-start"
            onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Copiado"), () => toast.error("No se pudo copiar: selecciona el texto y cópialo a mano"))}
          >
            Copiar enlace
          </Button>
        </div>
      ) : null}
      {claim ? (
        <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 py-1" data-testid="claim-active">
          <span>Enlace activo hasta el {formatDate(claim.expiresAt)}</span>
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api(path, { method: "DELETE" });
                setUrl(null);
                toast.success("Enlace anulado");
              })
            }
          >
            Anular
          </Button>
        </div>
      ) : null}
    </div>
  );
}
