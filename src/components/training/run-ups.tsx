"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import { formatDate, formatNum, TECHNICAL_EVENT_LABEL } from "@/lib/format";
import { sortMarks, summarizeRunUp, WIND_BAND_LABEL } from "@/lib/training/run-up";
import type { RunUpView } from "@/lib/training/run-up-service";

const EVENTS = ["JAVELIN", "LONG_JUMP", "TRIPLE_JUMP", "HIGH_JUMP", "POLE_VAULT"] as const;

/** «38,5» → 38.5; vacío → null; no es un número → NaN (el servidor lo rechaza, nunca se guarda un 0 inventado). */
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".").replace("−", "-")));

function useCall() {
  const router = useRouter();
  return async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      router.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
}

type Draft = { event: string; name: string; steps: string; note: string; marks: Array<{ label: string; distanceM: string }> };
const EMPTY: Draft = { event: "JAVELIN", name: "", steps: "", note: "", marks: [{ label: "Salida", distanceM: "" }] };

const toDraft = (r: RunUpView): Draft => ({ event: r.event, name: r.name, steps: r.steps === null ? "" : String(r.steps), note: r.note ?? "", marks: r.marks.map((m) => ({ label: m.label, distanceM: String(m.distanceM).replace(".", ",") })) });

function RunUpForm({ initial, submit, id, onDone }: { initial: Draft; submit: string; id?: string; onDone?: () => void }) {
  const call = useCall();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const setMark = (i: number, patch: Partial<Draft["marks"][number]>) => setF({ ...f, marks: f.marks.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const complete = f.name.trim() !== "" && f.marks.every((m) => m.label.trim() !== "" && Number.isFinite(num(m.distanceM) ?? NaN));
  const pre = id ?? "new";
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = { event: f.event, name: f.name, steps: num(f.steps), note: f.note || null, marks: f.marks.map((m) => ({ label: m.label, distanceM: num(m.distanceM) })) };
        const ok = await call(() => api(id ? `/api/training/run-ups/${id}` : "/api/training/run-ups", { method: id ? "PATCH" : "POST", body }), "Talonamiento guardado");
        setBusy(false);
        if (ok) {
          if (!id) setF(EMPTY);
          onDone?.();
        }
      }}
    >
      <Field label="Prueba" htmlFor={`ru-ev-${pre}`}>
        <Select id={`ru-ev-${pre}`} value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })}>
          {EVENTS.map((ev) => (
            <option key={ev} value={ev}>
              {TECHNICAL_EVENT_LABEL[ev]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nombre" htmlFor={`ru-name-${pre}`}>
        <Input id={`ru-name-${pre}`} value={f.name} maxLength={60} placeholder="Carrera completa" onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label="Apoyos de la carrera" htmlFor={`ru-steps-${pre}`}>
        <Input id={`ru-steps-${pre}`} inputMode="numeric" value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} />
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Marcas (metros desde la línea, tabla o listón)</legend>
        {f.marks.map((m, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={`Nombre de la marca ${i + 1}`} className="min-w-0 flex-1" value={m.label} maxLength={40} onChange={(e) => setMark(i, { label: e.target.value })} />
            <Input aria-label={`Metros de la marca ${i + 1}`} className="w-24" inputMode="decimal" placeholder="m" value={m.distanceM} onChange={(e) => setMark(i, { distanceM: e.target.value })} />
            {f.marks.length > 1 ? (
              <Button type="button" variant="ghost" className="min-h-11 min-w-11" aria-label={`Quitar la marca ${i + 1}`} onClick={() => setF({ ...f, marks: f.marks.filter((_, j) => j !== i) })}>
                ✕
              </Button>
            ) : null}
          </div>
        ))}
        {f.marks.length < 12 ? (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setF({ ...f, marks: [...f.marks, { label: "", distanceM: "" }] })}>
            Añadir marca
          </Button>
        ) : null}
      </fieldset>
      <Field label="Nota" htmlFor={`ru-note-${pre}`}>
        <Input id={`ru-note-${pre}`} value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
      <Button type="submit" className="min-h-11" disabled={!complete || busy}>
        {submit}
      </Button>
    </form>
  );
}

function CheckForm({ runUp, today }: { runUp: RunUpView; today: string }) {
  const call = useCall();
  const start = sortMarks(runUp.marks)[0];
  const empty = { date: today, distanceM: String(start.distanceM).replace(".", ","), windMs: "", offsetCm: "", place: "" };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof empty, v: string) => setF({ ...f, [k]: v });
  const id = runUp.id;
  return (
    <form
      className="grid gap-3"
      aria-label={`Apuntar en ${runUp.name}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const body = { date: f.date, distanceM: num(f.distanceM), windMs: num(f.windMs), offsetCm: num(f.offsetCm), place: f.place || null };
        if (await call(() => api(`/api/training/run-ups/${id}/checks`, { body }), "Apuntado")) setF(empty);
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label="Día" htmlFor={`ck-date-${id}`}>
          <Input id={`ck-date-${id}`} type="date" className="w-full min-w-0" value={f.date} onChange={(e) => set("date", e.target.value)} />
        </Field>
        <Field label="Salida (m)" htmlFor={`ck-dist-${id}`}>
          <Input id={`ck-dist-${id}`} inputMode="decimal" value={f.distanceM} onChange={(e) => set("distanceM", e.target.value)} />
        </Field>
        <Field label="Viento (m/s)" htmlFor={`ck-wind-${id}`} hint="A favor +, en contra −">
          <Input id={`ck-wind-${id}`} value={f.windMs} placeholder="+1,2" onChange={(e) => set("windMs", e.target.value)} />
        </Field>
        <Field label="A la línea (cm)" htmlFor={`ck-off-${id}`} hint="Antes +, pisado −">
          <Input id={`ck-off-${id}`} value={f.offsetCm} placeholder="12" onChange={(e) => set("offsetCm", e.target.value)} />
        </Field>
      </div>
      <Field label="Pista" htmlFor={`ck-place-${id}`}>
        <Input id={`ck-place-${id}`} value={f.place} maxLength={60} onChange={(e) => set("place", e.target.value)} />
      </Field>
      <Button type="submit" className="min-h-11" disabled={!f.date || !Number.isFinite(num(f.distanceM) ?? NaN)}>
        Apuntar
      </Button>
    </form>
  );
}

const signed = (n: number, d?: 1) => `${n > 0 ? "+" : ""}${formatNum(n, d)}`;

function RunUpCard({ runUp: r, today }: { runUp: RunUpView; today: string }) {
  const call = useCall();
  const [editing, setEditing] = useState(false);
  const bands = summarizeRunUp(r.checks);
  return (
    <Card className="py-4" data-testid="run-up">
      <CardContent className="grid gap-3 px-4 text-sm">
        <div>
          <h2 className="font-medium">{r.name}</h2>
          <p className="text-xs text-muted-foreground">
            {TECHNICAL_EVENT_LABEL[r.event] ?? r.event}
            {r.steps !== null ? ` · ${r.steps} apoyos` : ""}
          </p>
        </div>
        <ul className="grid gap-1" aria-label="Marcas">
          {sortMarks(r.marks).map((m, i) => (
            <li key={i} className="flex justify-between gap-2 border-b pb-1">
              <span className="min-w-0 truncate">{m.label}</span>
              <span className="font-semibold tabular-nums">{formatNum(m.distanceM, 2)} m</span>
            </li>
          ))}
        </ul>
        {r.note ? <p className="text-xs text-muted-foreground">{r.note}</p> : null}
        {bands.length ? (
          <ul className="grid gap-1 rounded-md border p-3" aria-label="Salida según el viento">
            {bands.map((b) => (
              <li key={b.band}>
                <span className="font-medium">{WIND_BAND_LABEL[b.band]}:</span> salida {formatNum(b.distanceM, 2)} m
                <span className="text-muted-foreground">
                  {" "}
                  (mediana de {b.count}
                  {b.offsetCm !== null ? `, a la línea ${signed(b.offsetCm)} cm` : ""}
                  {b.fouls ? `, ${b.fouls} ${b.fouls === 1 ? "pisada" : "pisadas"}` : ""})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Sin apuntes todavía.</p>
        )}
        <details className="rounded-md border p-3">
          <summary className="min-h-11 cursor-pointer content-center font-medium">Apuntar de hoy</summary>
          <div className="mt-2">
            <CheckForm runUp={r} today={today} />
          </div>
        </details>
        {r.checks.length ? (
          <details className="rounded-md border p-3">
            <summary className="min-h-11 cursor-pointer content-center font-medium">Historial ({r.checks.length})</summary>
            <ul className="mt-2 grid gap-1">
              {r.checks.slice(0, 30).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    {formatDate(c.date, { day: "numeric", month: "short", year: "2-digit" })} · {formatNum(c.distanceM, 2)} m
                    {c.windMs !== null ? ` · ${signed(c.windMs, 1)} m/s` : ""}
                    {c.offsetCm !== null ? ` · línea ${signed(c.offsetCm)} cm` : ""}
                    {c.place ? ` · ${c.place}` : ""}
                  </span>
                  <Button type="button" variant="ghost" className="min-h-11 min-w-11" aria-label={`Borrar el apunte del ${c.date}`} onClick={async () => (await confirmDialog({ title: "¿Borrar este apunte?" })) && void call(() => api(`/api/training/run-ups/${r.id}/checks/${c.id}`, { method: "DELETE" }), "Apunte borrado")}>
                    ✕
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {editing ? (
          <>
            <RunUpForm id={r.id} initial={toDraft(r)} submit="Guardar cambios" onDone={() => setEditing(false)} />
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => setEditing(true)}>
              Editar
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 text-destructive" onClick={async () => (await confirmDialog({ title: "¿Borrar el talonamiento y sus apuntes?" })) && void call(() => api(`/api/training/run-ups/${r.id}`, { method: "DELETE" }), "Talonamiento borrado")}>
              Borrar
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function RunUps({ runUps, today }: { runUps: RunUpView[]; today: string }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid h-fit gap-3">
        {runUps.map((r) => (
          <RunUpCard key={r.id} runUp={r} today={today} />
        ))}
        {!runUps.length ? <p className="text-sm text-muted-foreground">Aún no tienes ningún talonamiento.</p> : null}
      </div>
      <details className="h-fit rounded-lg border p-4" open={!runUps.length}>
        <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Nuevo talonamiento</summary>
        <div className="mt-3">
          <RunUpForm initial={EMPTY} submit="Crear" />
        </div>
      </details>
    </div>
  );
}
