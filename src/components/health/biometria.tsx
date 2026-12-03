"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { type BiomarkerKind, type BiomarkerValue, formatBiomarker, KIND_LABEL, SCALE_MAX } from "@/lib/health/biomarkers";

export type BiomarkerView = { id: string; name: string; unit: string; kind: BiomarkerKind; archived: boolean; points: { date: string; value: BiomarkerValue }[] };

const btn = "min-h-11";

/** NC9 · Biometría propia: alta de marcadores y registro por día. Cifrado; solo para ti. */
export function Biometria({ items, today }: { items: BiomarkerView[]; today: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState<BiomarkerKind>("number");
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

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
  const create = () => run(async () => { await api("/api/health/biomarkers", { body: { name, unit, kind } }); setName(""); setUnit(""); }, "Marcador creado");
  const record = (id: string, value: BiomarkerValue) => run(() => api(`/api/health/biomarkers/${id}/entries`, { method: "PUT", body: { date, value } }), "Registro guardado");
  async function del(b: BiomarkerView) {
    if (!(await confirmDialog({ title: `¿Borrar «${b.name}»?`, description: "Se borran también todos sus registros, de forma definitiva.", confirmLabel: "Borrar", destructive: true }))) return;
    await run(() => api(`/api/health/biomarkers/${b.id}`, { method: "DELETE" }), "Marcador borrado");
  }
  const archive = (b: BiomarkerView) => run(() => api(`/api/health/biomarkers/${b.id}`, { method: "PATCH", body: { archived: !b.archived } }), b.archived ? "Marcador activo" : "Marcador archivado");
  const clear = (b: BiomarkerView, d: string) => run(() => api(`/api/health/biomarkers/${b.id}/entries?date=${d}`, { method: "DELETE" }), "Registro borrado");

  return (
    <div className="grid gap-4">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4"><CardTitle className="text-base">Nuevo marcador</CardTitle></CardHeader>
        <CardContent className="grid gap-3 px-4">
          <Field label="Nombre" htmlFor="bio-name"><Input id="bio-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Tipo" htmlFor="bio-kind">
            <Select id="bio-kind" value={kind} onChange={(e) => setKind(e.target.value as BiomarkerKind)}>
              {(Object.keys(KIND_LABEL) as BiomarkerKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </Select>
          </Field>
          {kind === "number" ? <Field label="Unidad" htmlFor="bio-unit"><Input id="bio-unit" value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} /></Field> : null}
          <Button className={btn} disabled={busy || !name.trim()} onClick={create}>Crear marcador</Button>
        </CardContent>
      </Card>

      {items.length ? (
        <Field label="Fecha del registro" htmlFor="bio-date"><Input id="bio-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no tienes marcadores. Crea el primero arriba.</p>
      )}

      {items.map((b) => {
        const last = b.points.at(-1);
        const onDay = b.points.find((p) => p.date === date);
        return (
          <Card key={b.id} className="gap-3 py-4" data-testid={`bio-${b.id}`}>
            <CardHeader className="px-4">
              <CardTitle className="text-base">{b.name}{b.archived ? " (archivado)" : ""}</CardTitle>
              <p className="text-sm text-muted-foreground">{KIND_LABEL[b.kind]}{b.unit ? ` · ${b.unit}` : ""}{last ? ` · último: ${formatBiomarker(b.kind, b.unit, last.value)} (${formatDate(last.date, { day: "numeric", month: "short" })})` : " · sin registros"}</p>
            </CardHeader>
            <CardContent className="grid gap-3 px-4">
              {!b.archived ? (
                b.kind === "bool" ? (
                  <div className="flex gap-2" role="group" aria-label={`${b.name}: sí o no`}>
                    <Button className={btn} variant={onDay?.value === true ? "default" : "outline"} disabled={busy} onClick={() => record(b.id, true)}>Sí</Button>
                    <Button className={btn} variant={onDay?.value === false ? "default" : "outline"} disabled={busy} onClick={() => record(b.id, false)}>No</Button>
                  </div>
                ) : b.kind === "scale" ? (
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`${b.name}: de 0 a ${SCALE_MAX}`}>
                    {Array.from({ length: SCALE_MAX + 1 }, (_, n) => (
                      <Button key={n} className="min-h-11 min-w-11" variant={onDay?.value === n ? "default" : "outline"} disabled={busy} onClick={() => record(b.id, n)} aria-label={`${n}`}>{n}</Button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <Field label={`Valor${b.unit ? ` (${b.unit})` : ""}`} htmlFor={`v-${b.id}`}>
                      <Input id={`v-${b.id}`} inputMode="decimal" value={draft[b.id] ?? (typeof onDay?.value === "number" ? String(onDay.value) : "")} onChange={(e) => setDraft((d) => ({ ...d, [b.id]: e.target.value }))} />
                    </Field>
                    <Button className={btn} disabled={busy || !(draft[b.id] ?? "").trim()} onClick={() => { const n = Number((draft[b.id] ?? "").replace(",", ".")); if (!Number.isFinite(n)) toast.error("Número no válido"); else void record(b.id, n); }}>Guardar</Button>
                  </div>
                )
              ) : null}
              {b.points.length ? (
                <ul className="grid gap-1 text-sm">
                  {[...b.points].reverse().slice(0, 7).map((p) => (
                    <li key={p.date} className="flex items-center justify-between gap-2">
                      <span>{formatDate(p.date, { day: "numeric", month: "short" })}: {formatBiomarker(b.kind, b.unit, p.value)}</span>
                      <Button className={btn} variant="ghost" size="sm" disabled={busy} onClick={() => clear(b, p.date)} aria-label={`Quitar el registro del ${p.date}`}>Quitar</Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex gap-2">
                <Button className={btn} variant="outline" disabled={busy} onClick={() => archive(b)}>{b.archived ? "Reactivar" : "Archivar"}</Button>
                <Button className={btn} variant="outline" disabled={busy} onClick={() => del(b)}>Borrar</Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
