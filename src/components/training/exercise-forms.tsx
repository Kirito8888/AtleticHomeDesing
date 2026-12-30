"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { MultiChips } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { LOAD_TYPE_LABEL, LOAD_TYPES, type LoadKind } from "@/lib/training/load-types";
import { MUSCLE_LABEL, type Muscle, MUSCLES } from "@/lib/training/weekly-sets";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type ExerciseKind = { loadType: LoadKind; primaryMuscle: Muscle | null; secondaryMuscles: Muscle[] };

/** v3.21 · Con qué se carga (calculadora de discos) y qué grupos trabaja (series semanales). */
function KindFields({ value, onChange }: { value: ExerciseKind; onChange: (v: ExerciseKind) => void }) {
  const select = "h-9 w-full rounded-md border bg-background px-2 text-sm max-md:h-11";
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="ex-load">Se carga con</Label>
          <select id="ex-load" className={select} value={value.loadType} onChange={(e) => onChange({ ...value, loadType: e.target.value as LoadKind })}>
            {LOAD_TYPES.map((t) => (
              <option key={t} value={t}>
                {LOAD_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ex-muscle">Grupo principal</Label>
          <select id="ex-muscle" className={select} value={value.primaryMuscle ?? ""} onChange={(e) => onChange({ ...value, primaryMuscle: (e.target.value || null) as Muscle | null, secondaryMuscles: value.secondaryMuscles.filter((m) => m !== e.target.value) })}>
            <option value="">Sin grupo</option>
            {MUSCLES.map((m) => (
              <option key={m} value={m}>
                {MUSCLE_LABEL[m]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm">Grupos de apoyo{value.secondaryMuscles.length ? ` (${value.secondaryMuscles.length})` : ""}</summary>
        <MultiChips label="Grupos de apoyo" options={MUSCLES.filter((m) => m !== value.primaryMuscle).map((m) => ({ value: m, label: MUSCLE_LABEL[m] }))} value={value.secondaryMuscles} onChange={(v) => onChange({ ...value, secondaryMuscles: v })} />
      </details>
    </>
  );
}

export function NewExercise() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ExerciseKind>({ loadType: "BODYWEIGHT", primaryMuscle: null, secondaryMuscles: [] });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        + Nuevo ejercicio
      </Button>
    );
  return (
    <form
      className="grid gap-3 rounded-lg border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const ex = await api<{ id: string }>("/api/training/exercises", { body: { name, description: description || null, ...kind } });
          toast.success("Ejercicio creado");
          router.push(`/training/exercises/${ex.id}`);
        } catch (err) {
          toast.error((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="ex-name">Nombre</Label>
        <Input id="ex-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ex-desc">Instrucciones técnicas</Label>
        <Textarea id="ex-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={4} />
      </div>
      <KindFields value={kind} onChange={setKind} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !name.trim()}>
          Crear
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function ExerciseEditor({ id, name: n0, description: d0, kind: k0 }: { id: string; name: string; description: string; kind: ExerciseKind }) {
  const router = useRouter();
  const [name, setName] = useState(n0);
  const [description, setDescription] = useState(d0);
  const [kind, setKind] = useState(k0);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api(`/api/training/exercises/${id}`, { method: "PATCH", body: { name, description, ...kind } });
          toast.success("Ejercicio guardado");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="ex-name">Nombre</Label>
        <Input id="ex-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ex-desc">Instrucciones técnicas</Label>
        <Textarea id="ex-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={6} />
      </div>
      <KindFields value={kind} onChange={setKind} />
      <Button type="submit" size="sm" className="justify-self-start" disabled={busy || !name.trim()}>
        Guardar
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="justify-self-start text-destructive"
        disabled={busy}
        onClick={async () => {
          if (!(await confirmDialog({ title: "¿Borrar este ejercicio y su vídeo?", description: "No se puede deshacer.", confirmLabel: "Borrar", destructive: true }))) return;
          setBusy(true);
          try {
            await api(`/api/training/exercises/${id}`, { method: "DELETE" });
            toast.success("Ejercicio borrado");
            router.push("/training/exercises");
            router.refresh();
          } catch (err) {
            toast.error((err as Error).message);
            setBusy(false);
          }
        }}
      >
        Borrar ejercicio
      </Button>
    </form>
  );
}
