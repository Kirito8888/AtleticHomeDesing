"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Chips, Field, MultiChips } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { BODY_AREA_LABEL } from "@/lib/recovery/injury-rules";
import { sendOrQueue } from "@/lib/offline/outbox";
import {
  daysLabel,
  dueOn,
  HRV_MAX,
  HRV_MIN,
  hrvMean,
  LEGACY_ZONES,
  type LegacyRow,
  MAX_HRV_READINGS,
  MAX_SYMPTOMS,
  MAX_ZONES,
  SIDE_LABEL,
  SIDES,
  type Side,
  type Symptom,
  WEEKDAY_SHORT,
  WEEKDAYS,
  type Zone,
  zoneLabel,
} from "@/lib/recovery/morning";

type Check = { zones: Record<string, number>; symptoms: Record<string, boolean>; hrv: number[]; note: string } | null;

const PAIN = Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }));
const YES_NO = [
  { value: 1, label: "Sí" },
  { value: 0, label: "No" },
];
const DAY_OPTS = WEEKDAYS.map((d) => ({ value: d, label: WEEKDAY_SHORT[d] }));
const short = (d: string) => formatDate(d, { day: "numeric", month: "short" });
const num = (s: string) => Number(s.replace(",", "."));

/**
 * v3.8 AT5 · Control de la mañana en una vista: 1 toque por zona (0-10), síntomas sí/no, lecturas de VFC (media en
 * rMSSD) y nota. Sin red, el envío queda en la bandeja (`sendOrQueue` con `clientKey`, de la dueña) y se manda solo.
 */
export function MorningCheck(props: { date: string; zones: Zone[]; symptoms: Symptom[]; hrvDays: number[] | null; check: Check; legacy: LegacyRow[] }) {
  const { date, check } = props;
  const router = useRouter();
  const [zones, setZones] = useState<Record<string, number>>(check?.zones ?? {});
  const [symptoms, setSymptoms] = useState<Record<string, boolean>>(check?.symptoms ?? {});
  const [hrv, setHrv] = useState<number[]>(check?.hrv ?? []);
  const [reading, setReading] = useState("");
  const [note, setNote] = useState(check?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const live = props.zones.filter((z) => !z.archived);
  const liveSym = props.symptoms.filter((s) => !s.archived);
  const dueZones = live.filter((z) => dueOn(z, date) || zones[z.id] != null);
  const otherZones = live.filter((z) => !dueZones.includes(z));
  const dueSym = liveSym.filter((s) => dueOn(s, date) || symptoms[s.id] != null);
  const otherSym = liveSym.filter((s) => !dueSym.includes(s));
  const hrvDue = Boolean(props.hrvDays?.includes(((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1)) || hrv.length > 0;
  const mean = useMemo(() => hrvMean(hrv), [hrv]);
  const nothing = !live.length && !liveSym.length && !props.hrvDays?.length;

  function addReading() {
    const v = num(reading);
    if (!Number.isFinite(v) || v < HRV_MIN || v > HRV_MAX) {
      toast.error(`La lectura va de ${HRV_MIN} a ${HRV_MAX} ms`);
      return;
    }
    if (hrv.length >= MAX_HRV_READINGS) return;
    setHrv([...hrv, Math.round(v * 10) / 10]);
    setReading("");
  }

  async function save() {
    setBusy(true);
    setQueued(false);
    try {
      const body = { date, zones, symptoms, hrv, note, savedAt: Date.now() };
      const r = await sendOrQueue("/api/recovery/morning", body, "Control de la mañana", "POST", { idempotent: true });
      if (r === "queued") {
        setQueued(true);
      } else {
        toast.success("Control guardado");
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  const zoneRow = (z: Zone) => (
    <Field key={z.id} label={zoneLabel(z)}>
      <Chips label={`Dolor en ${zoneLabel(z)} (0 a 10)`} options={PAIN} value={zones[z.id] ?? null} onChange={(v) => setZones((m) => { const n = { ...m }; if (v == null) delete n[z.id]; else n[z.id] = v; return n; })} allowDeselect />
    </Field>
  );
  const symRow = (s: Symptom) => (
    <Field key={s.id} label={s.name}>
      <Chips label={s.name} options={YES_NO} value={symptoms[s.id] == null ? null : symptoms[s.id] ? 1 : 0} onChange={(v) => setSymptoms((m) => { const n = { ...m }; if (v == null) delete n[s.id]; else n[s.id] = v === 1; return n; })} allowDeselect />
    </Field>
  );

  return (
    <div className="grid gap-4">
      <Card className="gap-3 py-4" data-testid="morning-form">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Hoy, {short(date)}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 px-4">
          {nothing ? (
            <p className="text-sm">Aún no hay nada que preguntar: crea tus zonas o síntomas y elige qué días se preguntan en «Configurar el control». No se propone ninguno.</p>
          ) : null}
          {!nothing && !dueZones.length && !dueSym.length && !hrvDue ? <p className="text-sm">Hoy no toca ningún control. Puedes anotar otras zonas igualmente.</p> : null}
          {dueZones.length ? <div className="grid gap-3">{dueZones.map(zoneRow)}</div> : null}
          {dueSym.length ? <div className="grid gap-3">{dueSym.map(symRow)}</div> : null}
          {hrvDue ? (
            <Field label="VFC (rMSSD, ms): una lectura cada vez" htmlFor="hrv-reading" hint={mean != null ? `Media de ${hrv.length} lectura${hrv.length === 1 ? "" : "s"}: ${String(mean).replace(".", ",")} ms (se guarda como rMSSD)` : "Añade las lecturas de la serie; se guarda la media."}>
              <div className="flex gap-2">
                <Input
                  id="hrv-reading"
                  inputMode="decimal"
                  value={reading}
                  onChange={(e) => setReading(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addReading();
                    }
                  }}
                  className="min-h-11"
                />
                <Button type="button" variant="outline" className="min-h-11" onClick={addReading} disabled={hrv.length >= MAX_HRV_READINGS}>
                  Añadir lectura
                </Button>
              </div>
              {hrv.length ? (
                <ul className="flex flex-wrap gap-1.5" aria-label="Lecturas de VFC">
                  {hrv.map((r, i) => (
                    <li key={`${i}-${r}`}>
                      <Button type="button" variant="outline" className="min-h-11" aria-label={`Quitar lectura ${String(r).replace(".", ",")} ms`} onClick={() => setHrv(hrv.filter((_, j) => j !== i))}>
                        {String(r).replace(".", ",")} ✕
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Field>
          ) : null}
          {otherZones.length || otherSym.length ? (
            showAll ? (
              <div className="grid gap-3 border-t pt-3">
                {otherZones.map(zoneRow)}
                {otherSym.map(symRow)}
              </div>
            ) : (
              <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setShowAll(true)}>
                Anotar otras zonas hoy
              </Button>
            )
          ) : null}
          <details className="rounded-lg border p-3" open={Boolean(check?.note)}>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Nota (opcional)</summary>
            <Textarea aria-label="Nota del control" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="mt-2" />
          </details>
          <Button type="button" className="min-h-11" onClick={save} disabled={busy || nothing}>
            Guardar control
          </Button>
          {queued ? (
            <p role="status" data-testid="morning-queued" className="text-sm">
              Sin conexión: guardado en este móvil. Se enviará solo al volver la red.
            </p>
          ) : null}
        </CardContent>
      </Card>
      <MorningSetup zones={props.zones} symptoms={props.symptoms} hrvDays={props.hrvDays} />
      {props.legacy.length ? <LegacyZones rows={props.legacy} /> : null}
    </div>
  );
}

/** Zonas y síntomas propios y qué días se preguntan. Sin valores por defecto: ningún día marcado de partida. */
function MorningSetup({ zones, symptoms, hrvDays }: { zones: Zone[]; symptoms: Symptom[]; hrvDays: number[] | null }) {
  const router = useRouter();
  const [zName, setZName] = useState("");
  const [zSide, setZSide] = useState<Side>("none");
  const [zDays, setZDays] = useState<number[]>([]);
  const [zArea, setZArea] = useState<string>("");
  const [sName, setSName] = useState("");
  const [sDays, setSDays] = useState<number[]>([]);
  const [hDays, setHDays] = useState<number[]>(hrvDays ?? []);
  const [busy, setBusy] = useState(false);
  // Abierta de partida solo si no hay nada; luego la controla la usuaria (no se cierra al refrescar tras crear)
  const [open, setOpen] = useState(!zones.length && !symptoms.length);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }
  const addZone = () => run(async () => { await api("/api/recovery/morning/zones", { body: { name: zName, side: zSide, days: zDays, ...(zArea ? { area: zArea } : {}) } }); setZName(""); setZSide("none"); setZDays([]); setZArea(""); }, "Zona creada");
  const addSymptom = () => run(async () => { await api("/api/recovery/morning/symptoms", { body: { name: sName, days: sDays } }); setSName(""); setSDays([]); }, "Síntoma creado");
  const saveHrv = () => run(() => api("/api/settings/prefs", { method: "PATCH", body: { morningHrvDays: hDays.length ? hDays : null } }), hDays.length ? "Días de la VFC guardados" : "La VFC ya no se pregunta");
  async function del(kind: "zones" | "symptoms", id: string, name: string) {
    if (!(await confirmDialog({ title: `¿Borrar «${name}»?`, description: "Las anotaciones antiguas dejan de mostrar su nombre y las reglas que la usan dejan de avisar.", confirmLabel: "Borrar", destructive: true }))) return;
    await run(() => api(`/api/recovery/morning/${kind}/${id}`, { method: "DELETE" }), "Borrado");
  }
  const archive = (kind: "zones" | "symptoms", id: string, archived: boolean) => run(() => api(`/api/recovery/morning/${kind}/${id}`, { method: "PATCH", body: { archived: !archived } }), archived ? "Vuelve a preguntarse" : "Archivada: ya no se pregunta");

  const item = (kind: "zones" | "symptoms", id: string, name: string, days: number[], archived: boolean) => (
    <li key={id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0" data-testid={`setup-${id}`}>
      <span className="text-sm">
        <span className="font-medium">{name}</span> · {archived ? "archivada" : daysLabel(days)}
      </span>
      <span className="flex gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => archive(kind, id, archived)}>
          {archived ? "Reactivar" : "Archivar"}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => del(kind, id, name)}>
          Borrar
        </Button>
      </span>
    </li>
  );

  return (
    <details className="rounded-lg border p-3" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="min-h-11 cursor-pointer py-3 font-medium">Configurar el control</summary>
      <div className="mt-3 grid gap-5">
        <section className="grid gap-3" aria-labelledby="mz-title">
          <h2 id="mz-title" className="text-sm font-semibold">Zonas ({zones.length}/{MAX_ZONES})</h2>
          {zones.length ? <ul>{zones.map((z) => item("zones", z.id, zoneLabel(z), z.days, z.archived))}</ul> : null}
          <Field label="Nombre de la zona" htmlFor="mz-name">
            <Input id="mz-name" value={zName} maxLength={40} onChange={(e) => setZName(e.target.value)} className="min-h-11" />
          </Field>
          <Field label="Lado" htmlFor="mz-side">
            <Select id="mz-side" value={zSide} onChange={(e) => setZSide(e.target.value as Side)} className="min-h-11">
              {SIDES.map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
            </Select>
          </Field>
          <Field label="Zona de una lesión que sigue (opcional)" htmlFor="mz-area">
            <Select id="mz-area" value={zArea} onChange={(e) => setZArea(e.target.value)} className="min-h-11">
              <option value="">Ninguna</option>
              {(Object.keys(BODY_AREA_LABEL) as Array<keyof typeof BODY_AREA_LABEL>).map((a) => <option key={a} value={a}>{BODY_AREA_LABEL[a]}</option>)}
            </Select>
          </Field>
          <Field label="Qué días se pregunta">
            <MultiChips label="Días de la zona" options={DAY_OPTS} value={zDays} onChange={setZDays} />
          </Field>
          <Button type="button" className="min-h-11 justify-self-start" disabled={busy || !zName.trim() || !zDays.length || zones.length >= MAX_ZONES} onClick={addZone}>
            Crear zona
          </Button>
        </section>
        <section className="grid gap-3 border-t pt-4" aria-labelledby="ms-title">
          <h2 id="ms-title" className="text-sm font-semibold">Síntomas sí/no ({symptoms.length}/{MAX_SYMPTOMS})</h2>
          {symptoms.length ? <ul>{symptoms.map((s) => item("symptoms", s.id, s.name, s.days, s.archived))}</ul> : null}
          <Field label="Síntoma" htmlFor="ms-name">
            <Input id="ms-name" value={sName} maxLength={40} onChange={(e) => setSName(e.target.value)} className="min-h-11" />
          </Field>
          <Field label="Qué días se pregunta">
            <MultiChips label="Días del síntoma" options={DAY_OPTS} value={sDays} onChange={setSDays} />
          </Field>
          <Button type="button" className="min-h-11 justify-self-start" disabled={busy || !sName.trim() || !sDays.length || symptoms.length >= MAX_SYMPTOMS} onClick={addSymptom}>
            Crear síntoma
          </Button>
        </section>
        <section className="grid gap-3 border-t pt-4" aria-labelledby="mh-title">
          <h2 id="mh-title" className="text-sm font-semibold">VFC por series</h2>
          <p className="text-xs text-muted-foreground">Varias lecturas por la mañana; se guarda la media como rMSSD. Sin días marcados no se pregunta.</p>
          <MultiChips label="Días de la VFC" options={DAY_OPTS} value={hDays} onChange={setHDays} />
          <Button type="button" variant="outline" className="min-h-11 justify-self-start" disabled={busy} onClick={saveHrv}>
            Guardar días de la VFC
          </Button>
        </section>
      </div>
    </details>
  );
}

/** Puerta 0.3 · Controles antiguos (columnas fijas) como zonas importadas: solo lectura. */
function LegacyZones({ rows }: { rows: LegacyRow[] }) {
  return (
    <section className="rounded-lg border p-3" aria-labelledby="legacy-title" data-testid="legacy-zones">
      <h2 id="legacy-title" className="text-sm font-semibold">Zonas importadas (control anterior)</h2>
      <p className="text-xs text-muted-foreground">Lo anotado con el control rápido de Recuperación. Se sigue leyendo en «Mis reglas».</p>
      <ul className="mt-2 grid gap-1 text-sm">
        {LEGACY_ZONES.map((z) => {
          const last = rows.find((r) => r[z.field] != null);
          if (!last) return null;
          const v = last[z.field];
          return (
            <li key={z.field}>
              <span className="font-medium">{z.name}</span> (importada): {typeof v === "boolean" ? (v ? "con síntomas" : "sin síntomas") : `${v}/10`} · {short(last.date)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
