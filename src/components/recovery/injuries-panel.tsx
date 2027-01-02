"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { PainFigure } from "@/components/figure/pain-figure";
import type { BodySide } from "@/lib/figure/pain-map";
import type { FigureBody } from "@/lib/figure/rig-types";
import { BODY_AREA_LABEL, type BodyAreaName, injuryName } from "@/lib/recovery/injury-rules";
import { InjuryPhotos } from "@/components/recovery/injury-photos";
import { ReturnStepCard, type StepCardData } from "@/components/recovery/return-step-card";
import { clampPhase, painAllows } from "@/lib/recovery/return-phase";
import type { ProtocolPhases } from "@/lib/recovery/return-protocol";

export interface InjuryView {
  id: string;
  area: BodyAreaName;
  side: "LEFT" | "RIGHT" | "BOTH" | null;
  pain: number;
  limitsTraining: boolean;
  startedOn: string;
  resolvedOn: string | null;
  notes: string | null;
  /** Vuelta por fases (si se ha creado). */
  protocol?: ProtocolPhases | null;
  /** AT2 · fase actual (columna `current`: solo «Aceptar» la cambia) y propuesta de escalón. */
  protocolCurrent?: number;
  proposal?: StepCardData | null;
  /** v1.7 · fotos cifradas (solo si el servidor tiene clave de cifrado). */
  photos?: Array<{ id: string; takenOn: string }>;
}

const PAIN = Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }));

export function InjuriesPanel({ injuries, today, body, photos = false }: { body: FigureBody; injuries: InjuryView[]; today: string; photos?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pain, setPain] = useState<number | null>(3);
  const active = injuries.filter((i) => !i.resolvedOn);
  const past = injuries.filter((i) => i.resolvedOn).slice(0, 5);

  const [area, setArea] = useState<BodyAreaName>("KNEE");
  const [side, setSide] = useState<BodySide>(null);
  async function run(fn: () => Promise<unknown>, ok: string) {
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
  }

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="flex flex-row items-center justify-between px-4">
        <CardTitle className="text-sm">Molestias y lesiones</CardTitle>
        {!adding ? (
          <Button size="sm" variant="outline" aria-label="Añadir molestia" onClick={() => { setSide(null); setAdding(true); }}>
            Añadir
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-3 px-4">
        {/* La misma figura antes y durante el alta: tocar una zona abre el formulario con ella puesta */}
        {adding || active.length ? (
          <PainFigure
            body={body}
            label={adding ? "Toca la zona" : "Molestias activas: toca otra zona para añadirla"}
            items={adding ? [{ area, side, pain: pain ?? 0 }] : active}
            onPick={(a, s) => {
              setArea(a);
              setSide(s);
              setAdding(true);
            }}
          />
        ) : null}
        {adding ? (
          <form
            className="grid gap-3 rounded-md border p-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const ok = await run(
                () =>
                  api("/api/recovery/injuries", {
                    body: {
                      area: f.get("area"),
                      side: f.get("side") || null,
                      pain: pain ?? 0,
                      limitsTraining: f.get("limits") === "on",
                      startedOn: f.get("startedOn"),
                      notes: f.get("notes") || null,
                    },
                  }),
                "Molestia registrada",
              );
              if (ok) setAdding(false);
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <Field label="Zona" htmlFor="inj-area">
                <Select id="inj-area" name="area" value={area} onChange={(e) => setArea(e.target.value as BodyAreaName)}>
                  {Object.entries(BODY_AREA_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Lado" htmlFor="inj-side">
                <Select id="inj-side" name="side" value={side ?? ""} onChange={(e) => setSide((e.target.value || null) as BodySide)}>
                  <option value="">—</option>
                  <option value="LEFT">Izquierda</option>
                  <option value="RIGHT">Derecha</option>
                  <option value="BOTH">Ambos</option>
                </Select>
              </Field>
            </div>
            <Field label="Dolor (0–10)">
              <Chips label="Dolor" options={PAIN} value={pain} onChange={setPain} />
            </Field>
            <Field label="Desde" htmlFor="inj-start">
              <Input id="inj-start" name="startedOn" type="date" defaultValue={today} max={today} required />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="limits" className="size-4" /> Me limita al entrenar
            </label>
            <Field label="Notas" htmlFor="inj-notes">
              <Textarea id="inj-notes" name="notes" placeholder="Cómo empezó, qué movimientos duelen…" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy}>
                Guardar
              </Button>
            </div>
          </form>
        ) : null}

        {active.length ? (
          <ul className="grid gap-2" aria-label="Molestias activas">
            {active.map((i) => (
              <li key={i.id} className="grid gap-1 rounded-md border p-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{injuryName(i)}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">dolor {i.pain}/10</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Desde el {formatDate(i.startedOn, { day: "numeric", month: "short" })}
                  {i.limitsTraining ? " · limita el entreno" : ""}
                  {i.notes ? ` · ${i.notes}` : ""}
                </p>
                {i.protocol ? (
                  <ProtocolView injuryId={i.id} phases={i.protocol} current={i.protocolCurrent ?? 0} proposal={i.proposal ?? null} pain={i.pain} busy={busy} run={run} />
                ) : (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api(`/api/recovery/injuries/${i.id}/protocol`, { method: "POST" }), "Vuelta por fases creada")}>
                    Vuelta por fases
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(() => api(`/api/recovery/injuries/${i.id}`, { method: "PATCH", body: { resolvedOn: today } }), "Marcada como recuperada")}
                >
                  Ya estoy recuperado/a
                </Button>
                {photos ? <InjuryPhotos injuryId={i.id} today={today} photos={i.photos ?? []} /> : null}
              </li>
            ))}
          </ul>
        ) : !adding ? (
          <p className="text-sm text-muted-foreground">Sin molestias activas.</p>
        ) : null}

        {past.length ? (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Historial</summary>
            <ul className="mt-2 grid gap-1">
              {past.map((i) => (
                <li key={i.id}>
                  {injuryName(i)} · {formatDate(i.startedOn, { day: "numeric", month: "short" })} → {formatDate(i.resolvedOn!, { day: "numeric", month: "short" })}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <p className="text-xs text-muted-foreground">Dato de salud privado: no se envía a la IA y tu entrenador solo lo ve si le das el permiso de recuperación.</p>
      </CardContent>
    </Card>
  );
}

/** Fases de la vuelta tras lesión: la actual, sus criterios con casillas y el dolor máximo permitido. */
function ProtocolView({ injuryId, phases: initial, current, proposal, pain, busy, run }: { injuryId: string; phases: ProtocolPhases; current: number; proposal: StepCardData | null; pain: number; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean> }) {
  // Estado local: varios toques seguidos no deben pisarse con datos aún sin refrescar.
  const [phases, setPhases] = useState(initial);
  const cur = clampPhase(phases, current);
  const p = phases[cur];
  const save = (next: ProtocolPhases) => {
    setPhases(next);
    return run(() => api(`/api/recovery/injuries/${injuryId}/protocol`, { method: "PUT", body: { phases: next } }), "Guardado");
  };
  const toggle = (j: number, done: boolean) => save(phases.map((ph, k) => (k === cur ? { ...ph, criteria: ph.criteria.map((c, m) => (m === j ? { ...c, done } : c)) } : ph)));
  // Vacío = sin valor (nunca se propone una cifra)
  const setField = (k: number, patch: Partial<ProtocolPhases[number]>) => save(phases.map((ph, m) => (m === k ? { ...ph, ...patch } : ph)));
  const num = (v: string) => (v.trim() === "" ? null : Math.max(1, Math.round(Number(v)) || 1));
  return (
    <div className="grid gap-1.5 rounded-md bg-muted/50 p-2" aria-label="Vuelta por fases">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium">
          Fase {cur + 1}/{phases.length}: {p.name}
        </span>
        <span className={painAllows(phases, cur, pain) ? "text-muted-foreground" : "font-medium text-destructive"}>dolor máx. {p.maxPain}</span>
      </div>
      <ul className="grid gap-1">
        {p.criteria.map((c, j) => (
          <li key={j}>
            <label className="flex min-h-11 items-center gap-2 text-xs">
              <input type="checkbox" className="size-6 shrink-0" disabled={busy} checked={c.done} onChange={(e) => void toggle(j, e.target.checked)} />
              {c.text}
            </label>
          </li>
        ))}
      </ul>
      {!painAllows(phases, cur, pain) ? <p className="text-xs text-destructive">Con este dolor, quédate en esta fase (o vuelve a la anterior).</p> : null}
      {proposal ? <ReturnStepCard data={proposal} /> : null}
      <details className="text-xs">
        <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground">Topes de la fase (opcionales)</summary>
        <div className="grid gap-2 pb-1">
          {phases.map((ph, k) => (
            <fieldset key={k} className="grid gap-1 rounded border p-2">
              <legend className="px-1 font-medium">{ph.name}</legend>
              <label className="grid gap-0.5">
                Lanzamientos máx. por sesión
                <Input inputMode="numeric" defaultValue={ph.throwCap?.session ?? ""} disabled={busy} onBlur={(e) => { const v = num(e.target.value); if (v !== (ph.throwCap?.session ?? null)) void setField(k, { throwCap: { ...(ph.throwCap ?? {}), session: v } }); }} />
              </label>
              <label className="grid gap-0.5">
                Lanzamientos máx. por semana
                <Input inputMode="numeric" defaultValue={ph.throwCap?.week ?? ""} disabled={busy} onBlur={(e) => { const v = num(e.target.value); if (v !== (ph.throwCap?.week ?? null)) void setField(k, { throwCap: { ...(ph.throwCap ?? {}), week: v } }); }} />
              </label>
              <label className="grid gap-0.5">
                Intensidad máxima (texto o %)
                <Input defaultValue={ph.intensityMax ?? ""} maxLength={60} disabled={busy} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (ph.intensityMax ?? null)) void setField(k, { intensityMax: v }); }} />
              </label>
              <label className="grid gap-0.5">
                Sesiones sin dolor por encima de {ph.maxPain} para subir
                <Input inputMode="numeric" defaultValue={ph.advanceAfter ?? ""} disabled={busy} onBlur={(e) => { const v = num(e.target.value); if (v !== (ph.advanceAfter ?? null)) void setField(k, { advanceAfter: v }); }} />
              </label>
            </fieldset>
          ))}
        </div>
      </details>
    </div>
  );
}
