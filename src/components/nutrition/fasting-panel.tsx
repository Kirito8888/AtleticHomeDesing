"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/format";
import { api } from "@/lib/client-api";
import { FASTING_LONG_NOTICE, formatElapsed, LONG_FAST_MIN } from "@/lib/nutrition/fasting";

type Status = { state: "ACTIVE"; startAt: string; targetMinutes: number; elapsedMin: number; plannedEndAt: string; reached: boolean } | { state: "PLANNED"; startAt: string; targetMinutes: number; plannedEndAt: string; started: boolean } | { state: "NONE" };
type Fast = { id: string; startAt: string; endAt: string | null; targetMinutes: number; note: string | null };
type Schedule = { weekdays: number[]; startTime: string; targetMinutes: number; active: boolean } | null;
const DAYS: Array<[number, string]> = [[1, "L"], [2, "M"], [3, "X"], [4, "J"], [5, "V"], [6, "S"], [0, "D"]];

const fmt = (iso: string) => formatDateTime(iso, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Instante → «AAAA-MM-DDTHH:mm» de Madrid (valor de un datetime-local). */
const madridLocal = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

export function FastingPanel({ status, fasts, schedule }: { status: Status; fasts: Fast[]; schedule: Schedule }) {
  const router = useRouter();
  const [hours, setHours] = useState("16");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [eStart, setEStart] = useState("");
  const [eEnd, setEEnd] = useState("");
  const [sDays, setSDays] = useState<number[]>(schedule?.weekdays ?? []);
  const [sTime, setSTime] = useState(schedule?.startTime ?? "20:00");
  const [sHours, setSHours] = useState(String((schedule?.targetMinutes ?? 960) / 60));

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const target = Math.round(Number(hours.replace(",", ".")) * 60);
  const start = () => run(() => api("/api/nutrition/fasting", { method: "POST", body: { targetMinutes: target } }), "Ayuno empezado");
  const stop = (id: string) => run(() => api(`/api/nutrition/fasting/${id}`, { method: "PATCH", body: { stop: true } }), "Ayuno terminado");
  const saveEdit = (f: Fast) => run(async () => {
    await api(`/api/nutrition/fasting/${f.id}`, { method: "PATCH", body: { startAt: eStart, ...(f.endAt ? { endAt: eEnd } : {}) } });
    setEditing(null);
  }, "Ayuno corregido");
  const del = async (f: Fast) => {
    if (await confirmDialog({ title: "¿Borrar este ayuno?", description: fmt(f.startAt), confirmLabel: "Borrar" })) await run(() => api(`/api/nutrition/fasting/${f.id}`, { method: "DELETE" }), "Ayuno borrado");
  };
  const saveSchedule = () => run(() => api("/api/nutrition/fasting/schedule", { method: "PUT", body: { weekdays: sDays, startTime: sTime, targetMinutes: Math.round(Number(sHours.replace(",", ".")) * 60), active: true } }), "Horario guardado");
  const clearSchedule = () => run(() => api("/api/nutrition/fasting/schedule", { method: "DELETE" }), "Horario quitado");

  return (
    <div className="grid gap-4">
      <Card className="gap-3 py-4" data-testid="fasting-status">
        <CardContent className="grid gap-3 px-4 text-sm">
          {status.state === "ACTIVE" ? (
            <>
              <p data-testid="fasting-active"><strong>En ayuno: {formatElapsed(status.elapsedMin)}</strong> de {formatElapsed(status.targetMinutes)}. Empezó {fmt(status.startAt)}; fin previsto {fmt(status.plannedEndAt)}{status.reached ? " (objetivo cumplido)" : ""}.</p>
              {status.targetMinutes > LONG_FAST_MIN ? <p role="alert" className="text-amber-700 dark:text-amber-400">{FASTING_LONG_NOTICE}</p> : null}
              <FastStop id={fasts.find((f) => !f.endAt)?.id} onStop={stop} busy={busy} />
            </>
          ) : (
            <>
              {status.state === "PLANNED" ? <p data-testid="fasting-planned">Previsto: {fmt(status.startAt)} → {fmt(status.plannedEndAt)} ({formatElapsed(status.targetMinutes)}). No arranca solo: empézalo tú.</p> : <p className="text-muted-foreground">No tienes ningún ayuno en marcha.</p>}
              <div className="grid gap-1.5"><Label htmlFor="f-hours">Objetivo (horas, 1–48)</Label><Input id="f-hours" inputMode="decimal" className="min-h-11" value={hours} onChange={(e) => setHours(e.target.value)} /></div>
              {target > LONG_FAST_MIN ? <p role="alert" className="text-amber-700 dark:text-amber-400">{FASTING_LONG_NOTICE}</p> : null}
              <Button className="min-h-11" disabled={busy || !(target >= 60 && target <= 2880)} onClick={start} data-testid="fasting-start">Empezar ayuno</Button>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="gap-3 py-4">
        <CardContent className="grid gap-3 px-4 text-sm">
          <h2 className="text-sm font-semibold">Programar</h2>
          <p className="text-xs text-muted-foreground">El horario no empieza el ayuno por ti: «Hoy» te lo ofrece a su hora (Madrid).</p>
          <div role="group" aria-label="Días de inicio" className="flex flex-wrap gap-2">
            {DAYS.map(([n, l]) => (
              <button key={n} type="button" aria-pressed={sDays.includes(n)} onClick={() => setSDays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n]))} className={`size-11 rounded-md border text-sm ${sDays.includes(n) ? "bg-primary text-primary-foreground" : ""}`}>{l}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label htmlFor="s-time">Empieza a las</Label><Input id="s-time" type="time" className="min-h-11" value={sTime} onChange={(e) => setSTime(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="s-hours">Horas</Label><Input id="s-hours" inputMode="decimal" className="min-h-11" value={sHours} onChange={(e) => setSHours(e.target.value)} /></div>
          </div>
          <div className="flex gap-2">
            <Button className="min-h-11 flex-1" disabled={busy || !sDays.length} onClick={saveSchedule} data-testid="fasting-schedule-save">Guardar horario</Button>
            {schedule ? <Button variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={clearSchedule}>Quitar</Button> : null}
          </div>
        </CardContent>
      </Card>

      <section aria-label="Últimos 30 días" className="grid gap-2" data-testid="fasting-history">
        <h2 className="text-sm font-semibold">Últimos 30 días</h2>
        {!fasts.length ? <p className="text-sm text-muted-foreground">Aún no hay ayunos.</p> : null}
        {fasts.map((f) => (
          <Card key={f.id} className="gap-2 py-3">
            <CardContent className="grid gap-2 px-4 text-sm">
              <div className="flex justify-between gap-2">
                <span>{fmt(f.startAt)} → {f.endAt ? fmt(f.endAt) : "en curso"}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{f.endAt ? formatElapsed(Math.round((Date.parse(f.endAt) - Date.parse(f.startAt)) / 60_000)) : ""}</span>
              </div>
              {editing === f.id ? (
                <div className="grid gap-2">
                  <div className="grid gap-1.5"><Label htmlFor={`e-s-${f.id}`}>Inicio (Madrid)</Label><Input id={`e-s-${f.id}`} type="datetime-local" className="min-h-11" value={eStart} onChange={(e) => setEStart(e.target.value)} /></div>
                  {f.endAt ? <div className="grid gap-1.5"><Label htmlFor={`e-e-${f.id}`}>Fin (Madrid)</Label><Input id={`e-e-${f.id}`} type="datetime-local" className="min-h-11" value={eEnd} onChange={(e) => setEEnd(e.target.value)} /></div> : null}
                  <div className="flex gap-2">
                    <Button className="min-h-11 flex-1" disabled={busy} onClick={() => saveEdit(f)}>Guardar</Button>
                    <Button variant="outline" className="min-h-11 flex-1" onClick={() => setEditing(null)}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Button variant="outline" className="min-h-11 flex-1" onClick={() => { setEditing(f.id); setEStart(madridLocal(f.startAt)); setEEnd(f.endAt ? madridLocal(f.endAt) : ""); }}>Editar</Button>
                  <Button variant="outline" className="min-h-11 flex-1" onClick={() => del(f)}>Borrar</Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}

function FastStop({ id, onStop, busy }: { id: string | undefined; onStop: (id: string) => void; busy: boolean }) {
  if (!id) return null;
  return <Button className="min-h-11" disabled={busy} onClick={() => onStop(id)} data-testid="fasting-stop">Terminar ayuno</Button>;
}
