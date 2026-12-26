"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { parseMarkTime, TRACKING_NOTICE } from "@/lib/managed/tracking";

export interface TrackRow {
  id: string;
  date: string;
  title: string;
  status: "PLANNED" | "COMPLETED" | "SKIPPED";
  rpe: number | null;
  durationMin: number | null;
  note: string | null;
}

const RPES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const field = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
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
  return { busy, run };
}

/** Segundo toque: el RPE de la sesión que se acaba de marcar. Se puede dejar sin dato. */
function RpePanel({ row, busy, onPick, onSkip }: { row: TrackRow; busy: boolean; onPick: (n: number) => void; onSkip: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), [row.id]);
  return (
    <div role="group" aria-label={`RPE de ${row.title}`} data-testid="track-rpe" className="grid gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
      <p ref={ref} tabIndex={-1} className="outline-none">
        <span className="font-medium">{row.title}</span>: hecha. ¿Qué RPE te ha dicho? (1 muy suave, 10 máximo)
      </p>
      <div className="grid grid-cols-5 gap-2">
        {RPES.map((n) => (
          <Button key={n} type="button" variant="outline" className="h-11 tabular-nums" disabled={busy} aria-label={`RPE ${n}`} onClick={() => onPick(n)}>
            {n}
          </Button>
        ))}
      </div>
      {row.durationMin == null ? <p className="text-xs text-muted-foreground">Sin duración no se calcula la carga: añádela en «Seguimiento».</p> : null}
      <Button type="button" variant="ghost" className="h-11 justify-self-start" onClick={onSkip}>
        Dejar sin RPE
      </Button>
    </div>
  );
}

/** v3.12 E6 · Sesiones planificadas por anotar: hecha / no hecha en 1 toque y el RPE en el segundo. */
export function PendingSessions({ fichaId, rows }: { fichaId: string; rows: TrackRow[] }) {
  const { busy, run } = useRun();
  const [asking, setAsking] = useState<TrackRow | null>(null);
  const patch = (id: string, body: Record<string, unknown>) => api(`/api/coach/athletes/${fichaId}/sessions/${id}`, { method: "PATCH", body });
  const list = rows.filter((r) => r.id !== asking?.id);
  if (!rows.length && !asking) return null;
  return (
    <section aria-labelledby="track-pending" data-testid="track-pending" className="mb-4 grid gap-2">
      <h2 id="track-pending" className="text-sm font-semibold">Por anotar{list.length ? ` (${list.length})` : ""}</h2>
      {asking ? (
        <RpePanel
          row={asking}
          busy={busy}
          onSkip={() => setAsking(null)}
          onPick={(n) => void run(() => patch(asking.id, { rpe: n }), `RPE ${n} anotado`).then((ok) => ok && setAsking(null))}
        />
      ) : null}
      {list.length ? (
        <ul className="divide-y rounded-lg border px-3">
          {list.map((r) => (
            <li key={r.id} className="grid gap-2 py-2 text-sm" data-testid="track-row">
              <span>
                {formatDate(r.date, { weekday: "short", day: "numeric", month: "short" })} · <span className="font-medium">{r.title}</span>
              </span>
              <span className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11" disabled={busy} aria-label={`Hecha: ${r.title}, ${formatDate(r.date)}`} onClick={() => void run(() => patch(r.id, { status: "COMPLETED" }), "Anotada como hecha").then((ok) => ok && setAsking(r))}>
                  Hecha
                </Button>
                <Button type="button" variant="outline" className="h-11" disabled={busy} aria-label={`No hecha: ${r.title}, ${formatDate(r.date)}`} onClick={() => void run(() => patch(r.id, { status: "SKIPPED" }), "Anotada como no hecha")}>
                  No hecha
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const STATUS: Record<TrackRow["status"], string> = { PLANNED: "sin anotar", COMPLETED: "hecha", SKIPPED: "no hecha" };

function SessionForm({ fichaId, r }: { fichaId: string; r: TrackRow }) {
  const { busy, run } = useRun();
  const [v, setV] = useState({ status: r.status, rpe: r.rpe == null ? "" : String(r.rpe), min: r.durationMin == null ? "" : String(r.durationMin), note: r.note ?? "" });
  const done = v.status === "COMPLETED";
  return (
    <form
      className="grid gap-3 pb-3"
      onSubmit={(e) => {
        e.preventDefault();
        const body = { status: v.status, note: v.note.trim() || null, ...(done ? { rpe: v.rpe ? Number(v.rpe) : null, durationMin: v.min ? Number(v.min) : null } : {}) };
        void run(() => api(`/api/coach/athletes/${fichaId}/sessions/${r.id}`, { method: "PATCH", body }), "Sesión guardada");
      }}
    >
      <div className="grid grid-cols-3 gap-2">
        <label className="grid min-w-0 gap-1">
          Resultado
          <select className={field} value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as TrackRow["status"] })}>
            <option value="COMPLETED">Hecha</option>
            <option value="SKIPPED">No hecha</option>
            <option value="PLANNED">Sin anotar</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          RPE
          <select className={field} value={v.rpe} disabled={!done} onChange={(e) => setV({ ...v, rpe: e.target.value })}>
            <option value="">Sin dato</option>
            {(r.rpe != null && !Number.isInteger(r.rpe) ? [r.rpe, ...RPES] : RPES).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Minutos
          <Input type="number" inputMode="numeric" min={1} max={600} step={1} className="h-11" value={v.min} disabled={!done} onChange={(e) => setV({ ...v, min: e.target.value })} />
        </label>
      </div>
      <label className="grid min-w-0 gap-1">
        Nota
        <Input className="h-11" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      </label>
      <p className="text-xs text-muted-foreground">{TRACKING_NOTICE}</p>
      <Button type="submit" variant="outline" className="h-11" disabled={busy}>Guardar sesión</Button>
    </form>
  );
}

/** Historial reciente: cada sesión se abre para corregir resultado, RPE, duración y nota. */
export function SessionHistory({ fichaId, rows, readOnly }: { fichaId: string; rows: TrackRow[]; readOnly: boolean }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Aún no hay sesiones en estas semanas.</p>;
  return (
    <ul className="divide-y rounded-lg border px-3 text-sm" aria-label="Sesiones">
      {rows.map((r) => {
        const label = (
          <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="min-w-0 truncate">{formatDate(r.date)} · {r.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {STATUS[r.status]}
              {r.status === "COMPLETED" ? ` · ${r.rpe != null ? `RPE ${r.rpe}` : "sin RPE"}${r.durationMin != null ? ` · ${r.durationMin}′` : ""}` : ""}
            </span>
          </span>
        );
        return (
          <li key={r.id} data-testid="track-history">
            {readOnly ? (
              <span className="flex min-h-11 items-center">{label}</span>
            ) : (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center">{label}</summary>
                {/* la clave rehace el formulario cuando cambia lo guardado */}
                <SessionForm key={`${r.status}-${r.rpe}-${r.durationMin}-${r.note}`} fichaId={fichaId} r={r} />
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Borrar una marca o un test anotado a mano. */
export function DeleteResult({ url, label }: { url: string; label: string }) {
  const { busy, run } = useRun();
  return (
    <Button type="button" variant="ghost" className="h-11 shrink-0" disabled={busy} aria-label={`Borrar ${label}`} onClick={() => void run(() => api(url, { method: "DELETE" }), "Borrado")}>
      Borrar
    </Button>
  );
}

/** Alta de una marca: metros (concurso) o tiempo (carrera). */
export function MarkForm({ fichaId, today }: { fichaId: string; today: string }) {
  const { busy, run } = useRun();
  const [v, setV] = useState({ event: "RUN", dist: "", weight: "", value: "", date: today, competition: false });
  const run_ = v.event === "RUN";
  return (
    <form
      className="grid gap-3 text-sm"
      aria-label="Añadir marca"
      onSubmit={(e) => {
        e.preventDefault();
        const value = run_ ? parseMarkTime(v.value) : Number(v.value.replace(",", "."));
        if (!value) return void toast.error(run_ ? "Tiempo no válido: «12,34» o «1:02,35»" : "Marca no válida: metros, «45,20»");
        const common = { value, date: v.date, competition: v.competition };
        const body = run_ ? { kind: "TRACK_TIME", distanceM: Number(v.dist), ...common } : { kind: "TECHNICAL_MARK", event: v.event, implementWeightG: v.weight ? Number(v.weight) : null, ...common };
        void run(() => api(`/api/coach/athletes/${fichaId}/marks`, { body }), "Marca anotada").then((ok) => ok && setV((x) => ({ ...x, value: "" })));
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1">
          Prueba
          <select className={field} value={v.event} onChange={(e) => setV({ ...v, event: e.target.value, value: "" })}>
            <option value="RUN">Carrera (tiempo)</option>
            {Object.entries(TECHNICAL_EVENT_LABEL).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </label>
        {run_ ? (
          <label className="grid min-w-0 gap-1">
            Distancia (m)
            <Input type="number" inputMode="decimal" min={1} max={100000} step="any" required className="h-11" value={v.dist} onChange={(e) => setV({ ...v, dist: e.target.value })} />
          </label>
        ) : (
          <label className="grid min-w-0 gap-1">
            Implemento (g)
            <Input type="number" inputMode="numeric" min={50} max={20000} step={1} placeholder="opcional" className="h-11" value={v.weight} onChange={(e) => setV({ ...v, weight: e.target.value })} />
          </label>
        )}
        <label className="grid min-w-0 gap-1">
          {run_ ? "Tiempo" : "Marca (m)"}
          <Input inputMode={run_ ? "text" : "decimal"} required maxLength={12} placeholder={run_ ? "12,34 o 1:02,35" : "45,20"} className="h-11" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1">
          Fecha de la marca
          <Input type="date" max={today} required className="h-11" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5" checked={v.competition} onChange={(e) => setV({ ...v, competition: e.target.checked })} />
        En competición
      </label>
      <p className="text-xs text-muted-foreground">Una marca exacta con su fecha se puede buscar en resultados públicos: por eso no se guarda dónde fue.</p>
      <Button type="submit" variant="outline" className="h-11" disabled={busy}>Añadir marca</Button>
    </form>
  );
}

/** Alta de un test físico del catálogo (o propio). */
export function TestForm({ fichaId, today, catalog }: { fichaId: string; today: string; catalog: Array<{ key: string; name: string; unit: string }> }) {
  const { busy, run } = useRun();
  const [v, setV] = useState({ test: catalog[0].key, name: "", unit: "", higher: true, value: "", date: today });
  const custom = v.test === "custom";
  const unit = custom ? v.unit || "unidad" : catalog.find((c) => c.key === v.test)!.unit;
  return (
    <form
      className="grid gap-3 text-sm"
      aria-label="Añadir test"
      onSubmit={(e) => {
        e.preventDefault();
        const value = Number(v.value.replace(",", "."));
        if (!(value > 0)) return void toast.error("Resultado no válido");
        const body = { test: v.test, value, date: v.date, ...(custom ? { customName: v.name, customUnit: v.unit, customHigherIsBetter: v.higher } : {}) };
        void run(() => api(`/api/coach/athletes/${fichaId}/tests`, { body }), "Test anotado").then((ok) => ok && setV((x) => ({ ...x, value: "" })));
      }}
    >
      <label className="grid min-w-0 gap-1">
        Test
        <select className={field} value={v.test} onChange={(e) => setV({ ...v, test: e.target.value })}>
          {catalog.map((c) => (
            <option key={c.key} value={c.key}>{c.name}</option>
          ))}
          <option value="custom">Otro…</option>
        </select>
      </label>
      {custom ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="grid min-w-0 gap-1">
            Nombre del test
            <Input required maxLength={60} className="h-11" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </label>
          <label className="grid min-w-0 gap-1">
            Unidad
            <Input required maxLength={10} className="h-11" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} />
          </label>
          <label className="col-span-2 flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5" checked={v.higher} onChange={(e) => setV({ ...v, higher: e.target.checked })} />
            Más es mejor
          </label>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1">
          Resultado ({unit})
          <Input inputMode="decimal" required maxLength={10} className="h-11" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1">
          Fecha del test
          <Input type="date" max={today} required className="h-11" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">Solo rendimiento. {TRACKING_NOTICE}</p>
      <Button type="submit" variant="outline" className="h-11" disabled={busy}>Añadir test</Button>
    </form>
  );
}
