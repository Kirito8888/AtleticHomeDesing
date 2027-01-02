"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import { type GlucoseUnit, glucoseToMgdl, glucoseUnitLabel, glucoseValue } from "@/lib/health/glucose";

type Target = { lowMgdl: number; highMgdl: number } | null;

const show = (mgdl: number, unit: GlucoseUnit) => String(glucoseValue(mgdl, unit)).replace(".", ",");
const num = (s: string) => Number(s.trim().replace(",", "."));

/** Cómo se lee la glucosa: unidad y rango propio (opcional, sin valor por defecto). Se guarda siempre en mg/dL. */
export function GlucoseForm({ initial }: { initial: { unit: GlucoseUnit; target: Target } }) {
  const [unit, setUnit] = useState(initial.unit);
  const [low, setLow] = useState(initial.target ? show(initial.target.lowMgdl, initial.unit) : "");
  const [high, setHigh] = useState(initial.target ? show(initial.target.highMgdl, initial.unit) : "");
  const [saving, setSaving] = useState(false);

  /** Al cambiar de unidad, el rango escrito se convierte; lo que no sea un número se deja como está. */
  function changeUnit(next: GlucoseUnit) {
    const convert = (s: string) => (s.trim() && Number.isFinite(num(s)) ? show(glucoseToMgdl(num(s), unit), next) : s);
    setLow(convert);
    setHigh(convert);
    setUnit(next);
  }

  async function save() {
    const empty = !low.trim() && !high.trim();
    const target = empty ? null : { lowMgdl: glucoseToMgdl(num(low), unit), highMgdl: glucoseToMgdl(num(high), unit) };
    if (target && (!low.trim() || !high.trim() || !Number.isFinite(target.lowMgdl) || !Number.isFinite(target.highMgdl))) {
      toast.error("Pon el mínimo y el máximo, o deja los dos vacíos");
      return;
    }
    if (target && (target.lowMgdl < 40 || target.lowMgdl > 300 || target.highMgdl > 400 || target.lowMgdl >= target.highMgdl)) {
      toast.error(`El mínimo va de ${show(40, unit)} a ${show(300, unit)}, y el máximo, por encima de él y hasta ${show(400, unit)} ${glucoseUnitLabel(unit)}`);
      return;
    }
    setSaving(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { glucoseUnit: unit, glucoseTarget: target } });
      toast.success("Glucosa guardada");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-3" data-testid="glucose-settings">
      <p className="text-muted-foreground">Cómo quieres leer la glucosa. El rango es tuyo: déjalo vacío para no marcar ninguno.</p>
      <Field label="Unidad de glucosa" htmlFor="glucose-unit">
        <Select id="glucose-unit" value={unit} onChange={(e) => changeUnit(e.target.value as GlucoseUnit)}>
          <option value="mgdl">mg/dL</option>
          <option value="mmol">mmol/L</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mínimo del rango" htmlFor="glucose-low">
          <Input id="glucose-low" inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} />
        </Field>
        <Field label="Máximo del rango" htmlFor="glucose-high">
          <Input id="glucose-high" inputMode="decimal" value={high} onChange={(e) => setHigh(e.target.value)} />
        </Field>
      </div>
      <Button type="button" variant="outline" className="min-h-11" onClick={save} disabled={saving}>
        Guardar glucosa
      </Button>
    </div>
  );
}
