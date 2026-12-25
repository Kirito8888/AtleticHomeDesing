"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { SHARE_DAYS } from "@/lib/managed/share-days";

type Created = { id: string; url: string; icsUrl: string; expiresAt: string };

/** v3.11 E5 · Entregar el plan a una atleta sin cuenta: PDF, impresión y enlaces de solo lectura (página y calendario) que caducan. */
export function FichaDelivery({ id, archived, links }: { id: string; archived: boolean; links: Array<{ id: string; createdAt: string; expiresAt: string }> }) {
  const router = useRouter();
  const [days, setDays] = useState(String(SHARE_DAYS.default));
  const [created, setCreated] = useState<Created | null>(null);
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
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado");
    } catch {
      toast.error("No se pudo copiar: selecciona el texto y cópialo a mano");
    }
  };
  const absolute = (u: string) => (u.startsWith("/") ? `${window.location.origin}${u}` : u);
  const link = "inline-flex min-h-11 items-center justify-center rounded-md border px-3 font-medium hover:bg-accent";
  return (
    <div className="grid gap-4 pb-3 text-sm">
      <p className="text-muted-foreground">Sale el plan activo con el alias, sin datos de salud. Los borradores no se entregan.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <a className={link} href={`/api/coach/athletes/${id}/plan/pdf`} download data-testid="ficha-pdf">Descargar PDF</a>
        <a className={link} href={`/api/coach/athletes/${id}/plan/pdf?format=html`} target="_blank" rel="noopener" data-testid="ficha-print">Abrir para imprimir</a>
      </div>
      <section aria-label="Enlaces de solo lectura" className="grid gap-2">
        <h3 className="font-medium">Enlace de solo lectura</h3>
        <p className="text-xs text-muted-foreground">La atleta lo abre sin cuenta. Quien tenga el enlace ve el plan: mándaselo solo a ella y revócalo si se filtra.</p>
        {archived ? (
          <p>Ficha archivada: sus enlaces no funcionan mientras lo esté.</p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => setCreated(await api<Created>(`/api/coach/athletes/${id}/plan-links`, { body: { days: Number(days) } })));
            }}
          >
            <label className="grid gap-1">
              Caduca en (días)
              <Input type="number" inputMode="numeric" min={1} max={SHARE_DAYS.max} required value={days} onChange={(e) => setDays(e.target.value)} className="h-11 w-28" />
            </label>
            <Button type="submit" variant="outline" disabled={busy} className="h-11">Crear enlace</Button>
          </form>
        )}
        {created ? (
          <div role="status" data-testid="plan-link-created" className="grid gap-2 rounded-md border border-primary/40 bg-primary/5 p-3">
            <p>Enlace creado. <strong>Cópialo ahora</strong>: no se vuelve a mostrar.</p>
            {([["Plan", absolute(created.url), "plan-link-url"], ["Calendario (.ics)", absolute(created.icsUrl), "plan-link-ics"]] as const).map(([label, url, tid]) => (
              <div key={tid} className="grid gap-1">
                <label className="grid gap-1">
                  {label}
                  <Input readOnly value={url} data-testid={tid} onFocus={(e) => e.target.select()} className="h-11" />
                </label>
                <Button type="button" variant="outline" className="h-11 justify-self-start" onClick={() => void copy(url)}>Copiar {label === "Plan" ? "enlace del plan" : "enlace del calendario"}</Button>
              </div>
            ))}
          </div>
        ) : null}
        {links.length ? (
          <ul className="divide-y rounded-md border px-3" aria-label="Enlaces activos" data-testid="plan-links">
            {links.map((l) => (
              <li key={l.id} className="flex min-h-11 items-center justify-between gap-2 py-1">
                <span>Creado el {formatDate(l.createdAt)} · caduca el {formatDate(l.expiresAt)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11"
                  disabled={busy}
                  aria-label={`Revocar el enlace que caduca el ${formatDate(l.expiresAt)}`}
                  onClick={() =>
                    void run(async () => {
                      await api(`/api/coach/athletes/${id}/plan-links/${l.id}`, { method: "DELETE" });
                      if (created?.id === l.id) setCreated(null);
                      toast.success("Enlace revocado");
                    })
                  }
                >
                  Revocar
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
