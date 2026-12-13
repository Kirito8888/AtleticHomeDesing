"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { api } from "@/lib/client-api";

const YES_NO = [
  { value: 1, label: "Sí" },
  { value: 0, label: "No" },
];

/** v3.8 AT6 · Interruptores de los avisos «¿cómo estás?» (a la hora y al día siguiente). Sin configurar = no se avisa. */
export function PainFollowUpToggle({ initial }: { initial: { hour: boolean; nextDay: boolean } | null }) {
  const [v, setV] = useState<{ hour: boolean; nextDay: boolean } | null>(initial);
  async function set(next: { hour: boolean; nextDay: boolean }) {
    setV(next);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { painFollowUp: next.hour || next.nextDay ? next : null } });
      toast.success("Avisos guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    }
  }
  return (
    <details className="rounded-lg border p-3" data-testid="pain-followup">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Avisos para anotar el dolor después de entrenar</summary>
      <div className="grid gap-3">
        <p className="text-xs text-muted-foreground">Una notificación, una sola vez por sesión, sin datos de salud en el texto. Respeta tus horas de silencio.</p>
        <Field label="A la hora de cerrar la sesión">
          <Chips label="Aviso a la hora" options={YES_NO} value={v?.hour ? 1 : 0} onChange={(x) => x != null && set({ hour: x === 1, nextDay: v?.nextDay ?? false })} />
        </Field>
        <Field label="Al día siguiente">
          <Chips label="Aviso al día siguiente" options={YES_NO} value={v?.nextDay ? 1 : 0} onChange={(x) => x != null && set({ hour: v?.hour ?? false, nextDay: x === 1 })} />
        </Field>
      </div>
    </details>
  );
}
