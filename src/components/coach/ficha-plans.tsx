"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { DuplicateWeek, WeekTemplates } from "@/components/planning/manual-plan";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

export interface FichaMeso {
  code: string;
  name: string;
  status: string;
  source: string;
  variant: string | null;
  anchorDate: string | null;
  variants: Array<{ code: string; label: string; needsAnchor: boolean }>;
  weeks: number[];
  overlap: number;
}

/**
 * v3.11 E4 · Acciones sobre un bloque del plan de una ficha: activar el borrador (lo confirma la entrenadora: la ficha no tiene
 * cuenta), elegir versión, copiar semanas y borrar. En una ficha archivada la página no lo pinta.
 */
export function FichaMesoActions({ athleteId, m, templates, primary = true }: { primary?: boolean; athleteId: string; m: FichaMeso; templates: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [variant, setVariant] = useState(m.variant ?? "");
  const [anchor, setAnchor] = useState(m.anchorDate ?? "");
  const q = `?athleteId=${encodeURIComponent(athleteId)}`;
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      toast.success(await fn());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const option = m.variants.find((v) => v.code === variant);
  const code = encodeURIComponent(m.code);
  return (
    <div className="grid gap-3 text-sm" data-testid={`meso-actions-${m.code}`}>
      {m.status === "DRAFT" ? (
        <div className="grid gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <p>
            Es un <strong>borrador</strong>: revísalo. Al activarlo, sus días pasan a ser sesiones planificadas de la ficha.
          </p>
          {m.overlap ? <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2">En esas fechas ya hay {m.overlap} {m.overlap === 1 ? "sesión" : "sesiones"} de otro plan: convivirán los dos.</p> : null}
          <Button type="button" variant={primary ? "default" : "outline"} className="h-11" disabled={busy} data-testid="ficha-activate" onClick={() => void run(async () => `Plan activado: ${(await api<{ sessionsCreated: number }>(`/api/ai-plan/${code}/activate${q}`, { method: "POST" })).sessionsCreated} sesiones`)}>
            Activar en la ficha
          </Button>
        </div>
      ) : null}
      {m.variants.length ? (
        <form
          className="grid gap-2 rounded-lg border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await api<{ sessionsCreated: number; sessionsRemoved: number }>(`/api/planning/plan/variant${q}`, { body: { code: m.code, variant, anchorDate: option?.needsAnchor ? anchor || null : null } });
              return `${option?.label}: ${r.sessionsCreated} sesiones añadidas, ${r.sessionsRemoved} retiradas`;
            });
          }}
        >
          <label className="grid gap-1">
            Versión del plan
            <select className="h-11 rounded-md border bg-background px-2" value={variant} onChange={(e) => setVariant(e.target.value)}>
              {m.variants.map((v) => (
                <option key={v.code} value={v.code}>{v.label}{v.code === m.variant ? " (activa)" : ""}</option>
              ))}
            </select>
          </label>
          {option?.needsAnchor ? (
            <label className="grid gap-1">
              Fecha de la competición (cuenta los días hacia atrás)
              <Input type="date" className="h-11" value={anchor} onChange={(e) => setAnchor(e.target.value)} required />
            </label>
          ) : null}
          <Button type="submit" variant="outline" className="h-11" disabled={busy || (variant === m.variant && anchor === (m.anchorDate ?? ""))}>Usar esta versión</Button>
        </form>
      ) : null}
      {m.source === "MANUAL" ? (
        <details className="rounded-lg border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Copiar semanas</summary>
          <div className="grid gap-3 pb-3 [&_button]:min-h-11 [&_input]:min-h-11 [&_select]:min-h-11">
            <DuplicateWeek code={m.code} weeks={m.weeks} athleteId={athleteId} />
            <WeekTemplates code={m.code} weeks={m.weeks} templates={templates} athleteId={athleteId} />
          </div>
        </details>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        className="h-11 justify-self-start"
        disabled={busy}
        onClick={() =>
          void (async () => {
            if (!(await confirmDialog({ title: `¿Borrar ${m.code} · ${m.name}?`, description: "Se quitan sus sesiones planificadas; las hechas se quedan.", confirmLabel: "Borrar", destructive: true }))) return;
            await run(async () => (await api(`/api/planning/plan/${code}${q}`, { method: "DELETE" }), "Plan borrado"));
          })()
        }
      >
        Borrar este plan
      </Button>
    </div>
  );
}

/** v3.11 E4 · Competiciones de la ficha: añadir y quitar. El afinamiento va en la tarjeta de cada una. */
export function FichaCompetitions({ athleteId, readOnly, events, children }: { athleteId: string; readOnly: boolean; events: Array<{ id: string; title: string; when: string; fromPlan: boolean }>; children?: React.ReactNode }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const q = `?athleteId=${encodeURIComponent(athleteId)}`;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3 pb-3 text-sm">
      {events.length ? (
        <ul className="divide-y" aria-label="Próximas competiciones">
          {events.map((e) => (
            <li key={e.id} className="flex min-h-11 items-center justify-between gap-2">
              <span className="min-w-0">{e.when} · {e.title}</span>
              {readOnly || e.fromPlan ? null : (
                <Button type="button" variant="ghost" className="h-11" disabled={busy} aria-label={`Quitar ${e.title}`} onClick={() => void run(() => api(`/api/planning/events/${e.id}${q}`, { method: "DELETE" }), "Competición quitada")}>
                  Quitar
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Sin competiciones próximas.</p>
      )}
      {children}
      {readOnly ? null : (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api(`/api/planning/events${q}`, { body: { type: "COMPETITION", title, startAt: date } }), "Competición añadida").then((ok) => {
              if (ok) {
                setTitle("");
                setDate("");
              }
            });
          }}
        >
          <label className="grid gap-1">
            Competición
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className="h-11" />
          </label>
          <label className="grid gap-1">
            Fecha
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="h-11" />
          </label>
          <Button type="submit" variant="outline" disabled={busy} className="h-11">Añadir</Button>
        </form>
      )}
    </div>
  );
}

/** Enlaces para crear o copiar un plan en la ficha. */
export function FichaPlanLinks({ athleteId }: { athleteId: string }) {
  const cls = "inline-flex min-h-11 items-center justify-center rounded-md border px-3 font-medium hover:bg-accent";
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Link className={cls} href={`/coach/athletes/${athleteId}/plan/new`} data-testid="ficha-manual-new">Crear plan a mano</Link>
      <Link className={cls} href={`/coach/multi?athlete=${athleteId}`} data-testid="ficha-copy">Copiar semana tipo o plan mío</Link>
    </div>
  );
}
