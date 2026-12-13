"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

/**
 * v3.8 AT7a · Topes de las fotos de progreso del domingo (Puerta 0.5): tamaño por foto y número por domingo.
 * Vacío = valores de partida del producto; el servidor recorta al techo fijo.
 */
export function ProgressPhotoSettings({ initial, defaults, ceiling }: { initial: { maxMb: number; perSunday: number } | null; defaults: { maxMb: number; perSunday: number }; ceiling: { maxMb: number; perSunday: number } }) {
  const [mb, setMb] = useState(initial ? String(initial.maxMb).replace(".", ",") : "");
  const [n, setN] = useState(initial ? String(initial.perSunday) : "");
  const [busy, setBusy] = useState(false);
  async function save(reset = false) {
    setBusy(true);
    try {
      const maxMb = mb.trim() ? Number(mb.replace(",", ".")) : defaults.maxMb;
      const perSunday = n.trim() ? Number(n) : defaults.perSunday;
      if (!reset && (!(maxMb >= 0.5 && maxMb <= ceiling.maxMb) || !(Number.isInteger(perSunday) && perSunday >= 1 && perSunday <= ceiling.perSunday))) {
        throw new Error(`Tamaño entre 0,5 y ${ceiling.maxMb} MB; entre 1 y ${ceiling.perSunday} fotos`);
      }
      await api("/api/settings/prefs", { method: "PATCH", body: { progressPhotos: reset ? null : { maxMb, perSunday } } });
      if (reset) {
        setMb("");
        setN("");
      }
      toast.success("Topes guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-3 text-sm" data-testid="progress-photo-settings">
      <div className="grid grid-cols-2 gap-2">
        <Field label={`Tamaño máx. por foto (MB, hasta ${ceiling.maxMb})`} htmlFor="pp-mb">
          <Input id="pp-mb" inputMode="decimal" placeholder={String(defaults.maxMb)} value={mb} onChange={(e) => setMb(e.target.value)} />
        </Field>
        <Field label={`Fotos por domingo (hasta ${ceiling.perSunday})`} htmlFor="pp-n">
          <Input id="pp-n" inputMode="numeric" placeholder={String(defaults.perSunday)} value={n} onChange={(e) => setN(e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" disabled={busy} onClick={() => save()}>
          Guardar topes
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => save(true)}>
          Volver a los de partida
        </Button>
      </div>
    </div>
  );
}
