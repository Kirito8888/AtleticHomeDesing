"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, Field, MultiChips } from "@/components/form/chips";
import { ExercisePicker } from "@/components/training/exercise-picker";
import { useExercises } from "@/components/training/use-exercises";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import type { PickerContext } from "@/lib/training/exercise-search";
import { confirmDialog } from "@/components/ui/confirm-dialog";

/** v3.11 E4 · los mismos componentes sirven para el plan de una ficha sin cuenta: `athleteId` va en la URL y el servidor comprueba de quién es. */
const forAthlete = (url: string, athleteId?: string) => (athleteId ? `${url}?athleteId=${encodeURIComponent(athleteId)}` : url);

const TYPES = [
  { value: "STRENGTH", label: "Fuerza" },
  { value: "TECHNICAL", label: "Técnica" },
  { value: "TRACK", label: "Pista" },
  { value: "MIXED", label: "Mixta" },
] as const;
type Kind = (typeof TYPES)[number]["value"];
const DAYS = ["L", "M", "X", "J", "V", "S", "D"].map((label, value) => ({ value, label }));

/** Crear un plan propio (sin PDF ni IA): nombre, inicio, semanas y días. */
export function ManualPlanForm({ today, athleteId }: { today: string; athleteId?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [start, setStart] = useState(today);
  const [weeks, setWeeks] = useState<number | null>(4);
  const [weekdays, setWeekdays] = useState<number[]>([0, 2, 4]);
  const [type, setType] = useState<Kind>("STRENGTH");
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try {
      const r = await api<{ code: string }>(forAthlete("/api/planning/manual", athleteId), { body: { name, start, weeks, weekdays, type } });
      toast.success("Plan creado: rellena cada día");
      router.push(athleteId ? `/coach/athletes/${athleteId}/plan` : `/planning/meso/${r.code}`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <Field label="Nombre del plan" htmlFor="mp-name">
        <Input id="mp-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Pretemporada gimnasio" />
      </Field>
      <Field label="Empieza" htmlFor="mp-start">
        <Input id="mp-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      <Field label="Semanas">
        <Chips label="Semanas" options={[2, 3, 4, 6, 8, 12].map((w) => ({ value: w, label: String(w) }))} value={weeks} onChange={setWeeks} />
      </Field>
      <Field label="Días de entreno">
        <MultiChips label="Días de entreno" options={DAYS} value={weekdays} onChange={setWeekdays} />
      </Field>
      <Field label="Tipo de sesión por defecto">
        <Chips label="Tipo de sesión" options={[...TYPES]} value={type} onChange={(v) => v && setType(v)} />
      </Field>
      <Button type="button" disabled={busy || !name.trim() || !weeks || !weekdays.length} onClick={create}>
        Crear plan
      </Button>
    </div>
  );
}

type Row = { exercise: string; sets: string; load: string; rir: string; rest: string; how: string };

/** Editar un día del plan propio: ejercicios con series × reps, carga (kg o %RM), RIR y descanso. */
export function ManualDayEditor({
  dayId,
  backHref,
  initial,
  picker,
  showNotes = true,
  allWeeks = false,
  athleteId,
}: {
  dayId: string;
  /** Ficha sin cuenta dueña del plan (v3.11 E4). */
  athleteId?: string;
  backHref: string;
  initial: { title: string; durationMin: number | null; type: Kind; notes: string; rows: Row[] };
  picker: PickerContext;
  /** Borrador de rutina: las notas (calentamiento, dónde, por qué) no se editan aquí. */
  showNotes?: boolean;
  /** El plan tiene el mismo día en otras semanas: se ofrece «Aplicar a todas las semanas». */
  allWeeks?: boolean;
}) {
  const router = useRouter();
  const exercises = useExercises(picker);
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ fingerprint: string; changes: number; items: Array<{ dayId: string; week: number; date: string; exercise: string; before: string; after: string }> } | null>(null);
  const originals = new Set(initial.rows.map((r) => r.exercise));
  const body = () => ({ day: { ...v, rows: v.rows.filter((r) => r.exercise.trim()) }, exercises: picked.filter((n) => v.rows.some((r) => r.exercise === n)) });
  async function review() {
    setBusy(true);
    try {
      setPreview(await api(forAthlete(`/api/planning/manual/day/${dayId}/all-weeks`, athleteId), { method: "POST", body: { ...body(), dryRun: true } }));
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  }
  async function accept() {
    if (!preview) return;
    setBusy(true);
    try {
      await api(forAthlete(`/api/planning/manual/day/${dayId}/all-weeks`, athleteId), { method: "POST", body: { ...body(), dryRun: false, fingerprint: preview.fingerprint } });
      toast.success("Día guardado y cambios aplicados a todas las semanas");
      router.push(backHref);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  const setRow = (i: number, p: Partial<Row>) => setV((c) => ({ ...c, rows: c.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) }));
  async function save() {
    setBusy(true);
    try {
      await api(forAthlete(`/api/planning/manual/day/${dayId}`, athleteId), { method: "PUT", body: { ...v, rows: v.rows.filter((r) => r.exercise.trim()) } });
      toast.success("Día guardado");
      router.push(backHref);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem]">
        <Field label="Título" htmlFor="md-title">
          <Input id="md-title" value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
        </Field>
        <Field label="Minutos" htmlFor="md-min">
          <Input id="md-min" inputMode="numeric" value={v.durationMin ?? ""} onChange={(e) => setV({ ...v, durationMin: Number(e.target.value) || null })} />
        </Field>
        <Field label="Tipo" htmlFor="md-type">
          <Select id="md-type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as Kind })}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {showNotes ? (
        <Field label="Notas (calentamiento, objetivos…)" htmlFor="md-notes">
          <Textarea id="md-notes" value={v.notes} maxLength={2000} onChange={(e) => setV({ ...v, notes: e.target.value })} />
        </Field>
      ) : null}
      <div className="grid gap-2" aria-label="Ejercicios del día">
        {v.rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-md border p-2">
            <div className="flex gap-2">
              <ExercisePicker label={`Ejercicio ${i + 1}`} exercises={exercises} value={r.exercise} onValue={(exercise) => setRow(i, { exercise })} placeholder="Ejercicio" />
              <Button type="button" variant="ghost" size="sm" aria-label={`Quitar ejercicio ${i + 1}`} onClick={() => setV({ ...v, rows: v.rows.filter((_, j) => j !== i) })}>
                ✕
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input aria-label={`Series ${i + 1}`} value={r.sets} onChange={(e) => setRow(i, { sets: e.target.value })} placeholder="3 × 5" />
              <Input aria-label={`Carga ${i + 1}`} value={r.load} onChange={(e) => setRow(i, { load: e.target.value })} placeholder="80 % o 60 kg" />
              <Input aria-label={`RIR ${i + 1}`} value={r.rir} onChange={(e) => setRow(i, { rir: e.target.value })} placeholder="RIR 2" />
              <Input aria-label={`Descanso ${i + 1}`} value={r.rest} onChange={(e) => setRow(i, { rest: e.target.value })} placeholder="2′" />
            </div>
            <Input aria-label={`Cómo ${i + 1}`} value={r.how} onChange={(e) => setRow(i, { how: e.target.value })} placeholder="Cómo lo hago (opcional)" />
            {allWeeks && originals.has(r.exercise) ? (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-5" data-testid={`all-weeks-${i}`} checked={picked.includes(r.exercise)} onChange={(e) => { setPreview(null); setPicked((c) => (e.target.checked ? [...c, r.exercise] : c.filter((n) => n !== r.exercise))); }} />
                Aplicar a todas las semanas
              </label>
            ) : null}
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={v.rows.length >= 40} onClick={() => setV({ ...v, rows: [...v.rows, { exercise: "", sets: "", load: "", rir: "", rest: "", how: "" }] })}>
          + Ejercicio
        </Button>
        <p className="text-xs text-muted-foreground">Usa «3 × 5» en series y «80 %» en carga: así salen los kg con tu tabla de RM y el registro llega precargado.</p>
      </div>
      {preview ? (
        <div className="grid gap-2 rounded-md border border-primary/40 p-3" data-testid="all-weeks-preview">
          <p className="text-sm font-medium">Vista previa: {preview.items.length === 0 ? "ningún otro día cambiaría" : `${preview.items.length} cambio${preview.items.length === 1 ? "" : "s"} en ${new Set(preview.items.map((i) => i.dayId)).size} día(s) de otras semanas`}</p>
          <p className="text-xs text-muted-foreground">Las series se suman o restan respecto a cada semana (la progresión se conserva); el resto se sustituye. Nada se guarda hasta aceptar.</p>
          <ul className="grid gap-1 text-sm">
            {preview.items.map((i) => (
              <li key={`${i.dayId}-${i.exercise}`}>
                <strong>Semana {i.week}</strong> · {i.date} · {i.exercise}: {i.before} → {i.after}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !v.title.trim()} onClick={accept}>
              Aceptar y guardar
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPreview(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" disabled={busy || !v.title.trim()} onClick={picked.length ? review : save}>
          {picked.length ? "Revisar cambios en todas las semanas" : "Guardar día"}
        </Button>
      )}
      {allWeeks ? <p className="text-xs text-muted-foreground">«Aplicar a todas las semanas» lleva series, repeticiones, carga, RIR y descanso al mismo día de las demás semanas; no cambia nombres de ejercicio.</p> : null}
    </div>
  );
}

/** Copiar una semana en la siguiente. */
export function DuplicateWeek({ code, weeks, athleteId }: { code: string; weeks: number[]; athleteId?: string }) {
  const router = useRouter();
  const fid = (x: string) => (athleteId ? `${x}-${code}` : x); // en una ficha hay varios planes en la misma página
  const [from, setFrom] = useState(weeks[0]);
  const [busy, setBusy] = useState(false);
  if (weeks.length < 2) return null;
  return (
    <div className="flex flex-wrap items-end gap-2 text-sm">
      <Field label="Copiar la semana" htmlFor={fid("dup-from")}>
        <Select id={fid("dup-from")} value={from} onChange={(e) => setFrom(Number(e.target.value))}>
          {weeks.slice(0, -1).map((w) => (
            <option key={w} value={w}>
              S{w} → S{w + 1}
            </option>
          ))}
        </Select>
      </Field>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          if (!(await confirmDialog({ title: `¿Copiar la semana ${from} en la ${from + 1}?`, description: `Se sustituyen los días de la semana ${from + 1} por una copia de la ${from}.`, confirmLabel: "Copiar" }))) return;
          setBusy(true);
          try {
            const r = await api<{ copied: number }>(forAthlete(`/api/planning/manual/${code}/duplicate`, athleteId), { body: { from } });
            toast.success(`${r.copied} días copiados`);
            router.refresh();
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Duplicar semana
      </Button>
    </div>
  );
}

/** v1.6 · Semanas tipo: guardar una semana del plan propio y aplicarla a otra. */
export function WeekTemplates({ code, weeks, templates, athleteId }: { code: string; weeks: number[]; templates: Array<{ id: string; name: string }>; athleteId?: string }) {
  const router = useRouter();
  const fid = (x: string) => (athleteId ? `${x}-${code}` : x);
  const [week, setWeek] = useState(weeks[0]);
  const [name, setName] = useState("");
  const [tpl, setTpl] = useState(templates[0]?.id ?? "");
  const [target, setTarget] = useState(weeks[0]);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    try {
      toast.success(await fn());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!weeks.length) return null;
  return (
    <div className="grid gap-3 border-t pt-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Guardar la semana" htmlFor={fid("wt-week")}>
          <Select id={fid("wt-week")} value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w} value={w}>
                S{w}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="como semana tipo" htmlFor={fid("wt-name")}>
          <Input id={fid("wt-name")} value={name} maxLength={60} placeholder="Semana de carga" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !name.trim()}
          onClick={() => run(async () => (await api(forAthlete(`/api/planning/manual/${code}/week-template`, athleteId), { body: { name, week } }), setName(""), "Semana tipo guardada"))}
        >
          Guardar
        </Button>
      </div>
      {templates.length ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Aplicar la semana tipo" htmlFor={fid("wt-tpl")}>
            <Select id={fid("wt-tpl")} value={tpl} onChange={(e) => setTpl(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="a la semana" htmlFor={fid("wt-target")}>
            <Select id={fid("wt-target")} value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {weeks.map((w) => (
                <option key={w} value={w}>
                  S{w}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !tpl}
            onClick={async () => {
              if (!(await confirmDialog({ title: `¿Sustituir los días de la semana ${target}?`, description: "Se mantienen los ya hechos.", confirmLabel: "Sustituir" }))) return;
              void run(async () => `${(await api<{ applied: number }>(forAthlete(`/api/planning/manual/${code}/week-template`, athleteId), { method: "PUT", body: { week: target, templateId: tpl } })).applied} días aplicados`);
            }}
          >
            Aplicar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
