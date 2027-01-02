"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Activity, Dumbbell, Target } from "lucide-react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { RestTimer } from "@/components/training/rest-timer";
import { type AutoregContext, blocksToSets, type GymContext, StrengthLogger, type ExerciseBlock } from "@/components/training/strength-logger";
import type { PickerContext } from "@/lib/training/exercise-search";
import { type FeelingValue, FeelingsPicker } from "@/components/training/feelings-picker";
import { FATIGUE_ZONES, type FatigueZone } from "@/lib/training/zone-fatigue";
import { hasTechnicalData, IMPLEMENTS, initialTechnical, TechnicalLogger, technicalPayload, type TechnicalState } from "@/components/training/technical-logger";
import { initialTrack, TrackLogger, trackPayload, type TrackState } from "@/components/training/track-logger";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { clearDraft, enqueue, enqueuePatch, isNetworkError, loadDraft, saveDraft } from "@/lib/offline/outbox";
import { formatNum, formatTime } from "@/lib/format";
import { disciplineForTrack } from "@/lib/training/disciplines";
import type { PreviousByExercise } from "@/lib/training/previous-sets";
import type { FormKind as Kind, SessionFormInitial } from "@/lib/training/form-initial";

const RPE = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

export interface EventDefaults {
  modality: string | null;
  technicalEvent: string | null;
  profileDiscipline: string | null;
}

interface Created {
  id: string;
  tss: number | null;
  tssMethod: string | null;
  newPersonalRecords: Array<{ kind: string; value: number }>;
}

/** v3.2 J · Lo que se guarda en el borrador local (todo el formulario, para no perder series sin red). */
type DraftState = {
  clientId: string;
  type: Kind;
  date: string;
  title: string;
  minutes: string;
  rpe: number | null;
  kcal?: string;
  notes: string;
  tags: string;
  feelings: FeelingValue[];
  zones: Partial<Record<FatigueZone, number>>;
  planned: boolean;
  mixed: boolean;
  blocks: ExerciseBlock[];
  technical: TechnicalState;
  track: TrackState;
};

const setsIn = (d: DraftState) => d.blocks.reduce((n, b) => n + b.sets.filter((x) => !x.pending).length, 0);

function technicalFor(d?: EventDefaults): TechnicalState {
  const base = initialTechnical();
  if (!d?.technicalEvent) return base;
  const imps = IMPLEMENTS[d.technicalEvent];
  return { ...base, event: d.technicalEvent, implementWeightG: imps ? imps[imps.length - 1] : null };
}

function trackFor(d?: EventDefaults): TrackState {
  const base = initialTrack();
  return d?.modality ? { ...base, modality: d.modality } : base;
}

export function SessionForm({
  picker,
  defaultDate,
  bodyWeightKg,
  initialType = "STRENGTH",
  initial,
  sessionId,
  autoreg,
  nextKg,
  testWeek,
  eventDefaults,
  previous,
  gym,
}: {
  picker: PickerContext;
  defaultDate: string;
  bodyWeightKg: number | null;
  initialType?: Kind;
  /** Valores precargados (editar una sesión o repetir la última). */
  initial?: SessionFormInitial;
  /** Si se indica, se guarda con PATCH sobre esa sesión en vez de crear otra. */
  sessionId?: string;
  /** v1.6 · kg del día autorregulados (solo sugerencias; el plan no cambia). */
  autoreg?: AutoregContext;
  /** v3.7 AT4 · borradores de kg por desviación de RIR y aviso de semana de test. */
  nextKg?: Record<string, { kg: number; planKg: number; why: string }>;
  testWeek?: boolean;
  /** v2.1 · valores iniciales según la prueba del perfil (sin ellos, los de siempre). */
  eventDefaults?: EventDefaults;
  /** v2.10 · última sesión completada por ejercicio (precarga como referencia). */
  previous?: PreviousByExercise;
  /** v3.21 · discos, calentamiento, pauta y series de la semana. */
  gym?: GymContext;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random().toString(36).slice(2, 10)}`));
  const [type, setType] = useState<Kind>(initial?.type ?? initialType);
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [minutes, setMinutes] = useState(initial?.minutes ?? "");
  const [rpe, setRpe] = useState<number | null>(initial?.rpe ?? null);
  // Bloque NE · kcal activas del reloj (opcional): suben el objetivo del día; vacío = no se toca lo que ya hubiera
  const [kcal, setKcal] = useState("");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [feelings, setFeelings] = useState<FeelingValue[]>(initial?.feelings ?? []);
  const [zones, setZones] = useState<Partial<Record<FatigueZone, number>>>(initial?.zoneFatigue ?? {});
  const [planned, setPlanned] = useState(initial?.planned ?? false);
  const [mixed, setMixed] = useState(initial?.mixed ?? false);
  const [blocks, setBlocks] = useState<ExerciseBlock[]>(initial?.blocks ?? []);
  const [technical, setTechnical] = useState<TechnicalState>(initial?.technical ?? technicalFor(eventDefaults));
  const [track, setTrack] = useState<TrackState>(initial?.track ?? trackFor(eventDefaults));
  const [saving, setSaving] = useState(false);
  const [restSignal, setRestSignal] = useState<{ n: number; sec?: number | null }>({ n: 0 });

  const [templateName, setTemplateName] = useState("");
  // v3.2 J · Borrador local: cada cambio se copia en este dispositivo y se ofrece recuperarlo al volver
  const draftKey = sessionId ? `edit:${sessionId}` : "new";
  const [restorable, setRestorable] = useState<{ savedAt: number; data: DraftState } | null>(null);
  const [queued, setQueued] = useState(false);
  const dirty = useRef(false);
  const firstRender = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshot: DraftState = { clientId, type, date, title, minutes, rpe, kcal, notes, tags, feelings, zones, planned, mixed, blocks, technical, track };
  const snapshotJson = JSON.stringify(snapshot);
  // v3.2 I · «Guardar» solo se pega abajo cuando hay algo que guardar; en reposo queda en su sitio del formulario
  const initialJson = useRef(snapshotJson);
  const changed = snapshotJson !== initialJson.current;
  // Detalle plegado (principio 2): se abre solo si ya trae algo, para no esconder datos
  const [moreOpen, setMoreOpen] = useState(() => !!(initial?.notes || initial?.tags?.length || initial?.feelings?.length || Object.keys(initial?.zoneFatigue ?? {}).length || initial?.planned || initial?.mixed));

  useEffect(() => {
    let alive = true;
    loadDraft(draftKey)
      .then((d) => {
        if (alive && d && !dirty.current) setRestorable({ savedAt: d.savedAt, data: d.data as DraftState });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [draftKey]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    dirty.current = true;
    setQueued(false);
    const t = setTimeout(() => void saveDraft(draftKey, JSON.parse(snapshotJson)), 300);
    saveTimer.current = t;
    return () => clearTimeout(t);
  }, [draftKey, snapshotJson]);

  function restoreDraft() {
    const d = restorable?.data;
    if (!d) return;
    setClientId(d.clientId || clientId);
    setType(d.type);
    setDate(d.date);
    setTitle(d.title);
    setMinutes(d.minutes);
    setRpe(d.rpe);
    setKcal(d.kcal ?? "");
    setNotes(d.notes);
    setTags(d.tags);
    setFeelings(d.feelings ?? []);
    setZones(d.zones ?? {});
    setPlanned(d.planned);
    setMixed(d.mixed);
    setBlocks(d.blocks ?? []);
    setTechnical(d.technical);
    setTrack(d.track);
    if (d.notes || d.tags || d.feelings?.length || Object.keys(d.zones ?? {}).length || d.planned || d.mixed) setMoreOpen(true);
    setRestorable(null);
    toast.success("Registro recuperado");
  }

  function discardDraft() {
    setRestorable(null);
    void clearDraft(draftKey);
  }
  const pendingCount = blocks.reduce((n, b) => n + b.sets.filter((x) => x.pending).length, 0);

  /** Cuerpo de la API a partir del formulario, o un mensaje si falta algo. */
  function buildBody(): Record<string, unknown> | string {
    const durationMin = Number(minutes.replace(",", "."));
    const kcalNum = Number(kcal.replace(",", "."));
    if (kcal.trim() !== "" && (!Number.isFinite(kcalNum) || kcalNum < 0 || kcalNum > 20_000)) return "Las kcal deben estar entre 0 y 20.000.";
    const common = {
      date,
      title: title || null,
      status: planned ? "PLANNED" : "COMPLETED",
      durationSec: minutes && !Number.isNaN(durationMin) ? Math.round(durationMin * 60) : null,
      sessionRpe: rpe,
      ...(Number.isFinite(kcalNum) && kcal.trim() !== "" ? { kcal: Math.round(kcalNum) } : {}),
      notes: notes || null,
      tags: tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10),
      feelings: planned || !feelings.length ? null : feelings,
      zoneFatigue: planned || !Object.keys(zones).length ? null : zones,
    };
    if (mixed) {
      // Sesión mixta: cada parte con datos va en la misma sesión.
      const sets = blocksToSets(blocks);
      const t = trackPayload(track);
      const hasTrack = t.distanceM != null || t.movingTimeSec != null || t.intervals.length > 0;
      if (!sets.length && !hasTechnicalData(technical) && !hasTrack && !planned) return "Añade algo de fuerza, técnica o pista";
      return {
        ...common,
        type: "MIXED",
        strength: sets.length ? { bodyWeightKg, sets } : null,
        technical: hasTechnicalData(technical) ? technicalPayload(technical) : null,
        track: hasTrack ? t : null,
      };
    }
    if (type === "STRENGTH") {
      const sets = blocksToSets(blocks);
      if (!sets.length && !planned) return "Añade al menos una serie";
      return { ...common, type, discipline: "STRENGTH", strength: { bodyWeightKg, sets } };
    }
    if (type === "TECHNICAL") {
      if (!hasTechnicalData(technical) && !planned) return "Añade al menos un intento o un recuento rápido";
      return { ...common, type, discipline: technical.event.includes("JUMP") || technical.event === "POLE_VAULT" ? "JUMPS" : "THROWS", technical: technicalPayload(technical) };
    }
    return { ...common, type, discipline: disciplineForTrack(track.modality, eventDefaults?.profileDiscipline), track: trackPayload(track) };
  }

  async function saveTemplate() {
    const body = buildBody();
    if (typeof body === "string") return toast.error(body);
    if (!templateName.trim()) return toast.error("Ponle un nombre a la plantilla");
    try {
      const { date: _date, ...payload } = body;
      void _date;
      await api("/api/training/templates", { body: { name: templateName.trim(), payload } });
      toast.success(`Plantilla «${templateName.trim()}» guardada`);
      setTemplateName("");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = buildBody();
    if (typeof body === "string") return toast.error(body);

    setSaving(true);
    // Lo que se envía o se encola ya no es un borrador: que no lo vuelva a escribir un guardado pendiente
    if (saveTimer.current) clearTimeout(saveTimer.current);
    // Cada sesión nueva lleva un id del dispositivo: si se reenvía (sin conexión), no se duplica
    const withId = sessionId ? body : { ...body, clientId };
    try {
      const s = sessionId
        ? await api<Created>(`/api/training/sessions/${sessionId}`, { method: "PATCH", body })
        : await api<Created>("/api/training/sessions", { body: withId });
      void clearDraft(draftKey);
      dirty.current = false;
      const prs = s.newPersonalRecords.length ? ` · ${s.newPersonalRecords.length} marca(s) personal(es) 🎉` : "";
      toast.success(planned ? "Sesión planificada" : `Guardada${s.tss != null ? ` · ${formatNum(s.tss)} TSS` : ""}${prs}`);
      router.push(`/training/${s.id}`);
      router.refresh();
    } catch (err) {
      if (isNetworkError(err)) {
        try {
          // Sesión nueva: por su clientId. Cambios (completar la planificada): un PATCH por sesión, gana el último.
          if (sessionId) await enqueuePatch(sessionId, `/api/training/sessions/${sessionId}`, body, title || "Cambios de la sesión");
          else await enqueue({ id: clientId, url: "/api/training/sessions", body: withId, label: title || "Sesión" });
          await clearDraft(draftKey);
          dirty.current = false;
          setQueued(true);
          toast.success("Sin conexión: la sesión queda guardada en el móvil y se enviará sola al volver la cobertura");
          // Sin red no se puede cargar otra página: se queda aquí; el aviso de arriba cuenta lo pendiente
          setSaving(false);
          return;
        } catch {
          // sin IndexedDB: se informa del error normal
        }
      }
      toast.error((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {restorable ? (
        <div role="status" data-testid="draft-restore" className="grid gap-2 rounded-md border border-dashed p-3 text-sm">
          <p>
            Tienes un registro sin terminar en este móvil ({setsIn(restorable.data)} serie(s), {formatTime(new Date(restorable.savedAt))}).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={restoreDraft}>
              Recuperar
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={discardDraft}>
              Descartar
            </Button>
          </div>
        </div>
      ) : null}
      <Tabs value={type} onValueChange={(v) => setType(v as Kind)}>
        <TabsList>
          <TabsTrigger value="STRENGTH">
            <Dumbbell /> Fuerza
          </TabsTrigger>
          <TabsTrigger value="TECHNICAL">
            <Target /> Técnica
          </TabsTrigger>
          <TabsTrigger value="TRACK">
            <Activity /> Pista
          </TabsTrigger>
        </TabsList>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha" htmlFor="date">
            <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Duración (min)" htmlFor="minutes">
            <Input id="minutes" inputMode="numeric" placeholder="75" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </Field>
          <div className="col-span-2">
            <Field label="Título (opcional)" htmlFor="title">
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="p.ej. Fuerza máxima tren inferior" />
            </Field>
          </div>
        </div>

        <TabsContent value="STRENGTH">
          <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-20 mb-3 md:top-2">
            <RestTimer autoStart={restSignal} />
          </div>
          <StrengthLogger
            picker={picker}
            blocks={blocks}
            onChange={setBlocks}
            bodyWeightKg={bodyWeightKg}
            onSetCompleted={(sec) => setRestSignal((r) => ({ n: r.n + 1, sec }))}
            previous={previous}
            autoreg={autoreg}
            nextKg={nextKg}
            testWeek={testWeek}
            gym={gym}
            date={date}
            planned={planned}
          />
        </TabsContent>
        <TabsContent value="TECHNICAL">
          <TechnicalLogger value={technical} onChange={setTechnical} />
        </TabsContent>
        <TabsContent value="TRACK">
          <TrackLogger value={track} onChange={setTrack} />
        </TabsContent>
      </Tabs>

      <Field label="RPE de la sesión" hint="Esfuerzo global (Foster, 1–10). Con la duración, es el método de carga más fiable para fuerza y técnica.">
        <Chips label="RPE de la sesión" options={RPE} value={rpe} onChange={setRpe} allowDeselect />
      </Field>

      <details data-testid="session-more" className="rounded-md border" open={moreOpen} onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Más detalles (opcional)</summary>
        <div className="grid gap-5 p-3">
        <Field label="kcal del reloj (opcional)" hint="Calorías activas de la sesión. Si las pones, se suman al objetivo del día; si no, se estiman con el pulso o la duración y el esfuerzo.">
          <Input inputMode="numeric" className="h-11" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="p. ej. 520" data-testid="session-kcal" />
        </Field>
        {!planned ? (
          <Field label="Sensaciones al terminar" hint="¿Alguna molestia? Toca la zona y marca el dolor. Avisa en Inicio si hace falta.">
            <FeelingsPicker body={gym?.figure ?? "male"} value={feelings} onChange={setFeelings} />
          </Field>
        ) : null}
        {!planned ? (
          <Field label="Fatiga por zona (opcional)" hint="0 = nada · 10 = muy cargada. Entra en el semáforo de Inicio.">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(Object.keys(FATIGUE_ZONES) as FatigueZone[]).map((z) => (
                <label key={z} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-sm">
                  {FATIGUE_ZONES[z]}
                  <select
                    aria-label={`Fatiga en ${FATIGUE_ZONES[z].toLowerCase()}`}
                    className="h-8 max-md:h-11 rounded-md border bg-background px-1 tabular-nums"
                    value={zones[z] ?? ""}
                    onChange={(e) => {
                      const { [z]: _drop, ...rest } = zones;
                      void _drop;
                      setZones(e.target.value === "" ? rest : { ...rest, [z]: Number(e.target.value) });
                    }}
                  >
                    <option value="">—</option>
                    {Array.from({ length: 11 }, (_, i) => (
                      <option key={i} value={i}>
                        {i}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </Field>
        ) : null}

        <Field label="Notas" htmlFor="notes">
          <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Sensaciones, molestias, condiciones…" />
        </Field>
        <Field label="Etiquetas (diario técnico)" htmlFor="tags" hint="Separadas por comas: salida, bloqueo, viento…">
          <Input id="tags" value={tags} maxLength={200} onChange={(e) => setTags(e.target.value)} placeholder="bloqueo, brazo largo" />
        </Field>

        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={mixed} onChange={(e) => setMixed(e.target.checked)} />
          Sesión mixta: guardar a la vez fuerza, técnica y pista (rellena cada pestaña)
        </label>

        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={planned} onChange={(e) => setPlanned(e.target.checked)} />
          Guardar como planificada (no suma carga)
        </label>

        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Guardar como plantilla</p>
          <div className="mt-3 flex gap-2">
            <Input
              aria-label="Nombre de la plantilla"
              placeholder="p.ej. Fuerza A"
              value={templateName}
              maxLength={80}
              onChange={(e) => setTemplateName(e.target.value)}
            />
            <Button type="button" variant="outline" onClick={saveTemplate}>
              Guardar plantilla
            </Button>
          </div>
        </div>
        </div>
      </details>

      {pendingCount ? (
        <p role="status" className="rounded-md border border-dashed p-3 text-sm text-muted-foreground" data-testid="pending-warning">
          {pendingCount === 1 ? "1 serie de referencia sin marcar «Hecha» no se guardará." : `${pendingCount} series de referencia sin marcar «Hecha» no se guardarán.`}
        </p>
      ) : null}

      {queued ? (
        <p role="status" data-testid="session-queued" className="rounded-md border border-dashed p-2 text-sm text-muted-foreground">
          Guardada en este móvil: se enviará sola al volver la cobertura.
        </p>
      ) : null}
      <div data-sticky-action className={cn("z-10", changed && "sticky bottom-20 border-t bg-background/95 py-2 md:bottom-4")}>
        <Button type="submit" size="lg" className="h-12 w-full text-base shadow-lg" disabled={saving}>
          {saving ? "Guardando…" : sessionId ? "Guardar cambios" : "Guardar sesión"}
        </Button>
      </div>
    </form>
  );
}
