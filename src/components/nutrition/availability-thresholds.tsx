"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

type T = { targetMale: number; targetFemale: number; low: number };
const num = (v: string) => Number(v.trim().replace(",", "."));

/** NE3 · umbrales de la disponibilidad energética (kcal/kg de masa libre de grasa). */
export function AvailabilityThresholds({ initial }: { initial: T }) {
  const router = useRouter();
  const [v, setV] = useState({ targetMale: String(initial.targetMale), targetFemale: String(initial.targetFemale), low: String(initial.low) });
  const [busy, setBusy] = useState(false);
  const fields = [
    ["targetMale", "Objetivo en hombres que entrenan"],
    ["targetFemale", "Objetivo en mujeres"],
    ["low", "Por debajo de esto es «baja»"],
  ] as const;

  async function save() {
    const body = { targetMale: num(v.targetMale), targetFemale: num(v.targetFemale), low: num(v.low) };
    if (Object.values(body).some((n) => !Number.isFinite(n))) return void toast.error("Escribe números");
    if (body.low >= body.targetMale || body.low >= body.targetFemale) return void toast.error("El umbral de «baja» debe ser menor que los objetivos");
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { availability: body } });
      toast.success("Umbrales guardados");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3" data-testid="availability-thresholds">
      {fields.map(([k, label]) => (
        <label key={k} className="grid gap-1 text-sm">
          {label} (kcal/kg)
          <Input inputMode="decimal" className="h-11" value={v[k]} data-testid={`ea-${k}`} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        </label>
      ))}
      <Button type="button" className="min-h-11" disabled={busy} onClick={() => void save()} data-testid="ea-save">
        Guardar umbrales
      </Button>
    </div>
  );
}
