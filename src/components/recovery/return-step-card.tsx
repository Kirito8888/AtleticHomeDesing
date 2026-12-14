"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { StepKind } from "@/lib/recovery/return-step";

export type StepCardData = {
  injuryId: string;
  area: string;
  phaseName: string;
  phaseIndex: number;
  phaseCount: number;
  maxPain: number;
  intensityMax: string | null;
  throwCap: { session: number | null; week: number | null } | null;
  step: { kind: StepKind; from: number; to: number; reason: string };
};

const TITLE: Record<StepKind, string> = { advance: "Propuesta: subir de fase", repeat: "Propuesta: repetir la fase", "step-down": "Propuesta: bajar de fase", blocked: "Todavía no se puede subir" };

/**
 * v3.7 AT2 · escalón propuesto (borrador). Nada cambia hasta «Aceptar»; repetir y bloqueado solo informan.
 * Dato de salud: solo la dueña (o la entrenadora con RECOVERY + COACH_RECOVERY, en solo lectura).
 */
export function ReturnStepCard({ data, readOnly = false, primary = true }: { data: StepCardData; readOnly?: boolean; primary?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { step } = data;
  const canAccept = !readOnly && (step.kind === "advance" || step.kind === "step-down");
  async function accept() {
    setBusy(true);
    try {
      await api(`/api/recovery/injuries/${data.injuryId}/protocol/step`, { method: "POST", body: { from: step.from, to: step.to } });
      toast.success("Fase cambiada");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const caps = [data.throwCap?.session ? `${data.throwCap.session} por sesión` : null, data.throwCap?.week ? `${data.throwCap.week} por semana` : null].filter(Boolean);
  return (
    <section data-testid="return-step" data-kind={step.kind} aria-label="Vuelta tras lesión: propuesta" className="grid gap-1.5 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Vuelta tras lesión · fase {data.phaseIndex + 1}/{data.phaseCount}: {data.phaseName} · dolor máx. {data.maxPain}
        {data.intensityMax ? ` · intensidad máx. ${data.intensityMax}` : ""}
        {caps.length ? ` · lanzamientos: ${caps.join(", ")}` : ""}
      </p>
      <p className="font-medium">{TITLE[step.kind]}</p>
      <p data-testid="return-step-reason" className="text-xs">{step.reason}</p>
      <p className="text-xs text-muted-foreground">Es un borrador: nada cambia hasta que lo aceptes.</p>
      {canAccept ? (
        <Button size="sm" variant={primary ? "default" : "outline"} className="min-h-11" disabled={busy} onClick={() => void accept()}>
          {step.kind === "advance" ? "Aceptar: subir de fase" : "Aceptar: bajar de fase"}
        </Button>
      ) : null}
    </section>
  );
}
