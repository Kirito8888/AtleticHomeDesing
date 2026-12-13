"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { PainChips } from "@/components/training/pain-chips";
import { Button } from "@/components/ui/button";
import { sendOrQueue } from "@/lib/offline/outbox";
import type { Zone } from "@/lib/recovery/morning";
import { type Moment, MOMENT_LABEL, type SessionPainView } from "@/lib/recovery/session-pain";

/**
 * v3.8 AT6 · Hoja de 1 toque para el dolor «a la hora» / «al día siguiente» (la abre el aviso). Un toque en una zona (o en
 * «Sin dolor») guarda y cierra; sin red queda en la bandeja con `clientKey` (de la dueña) y se manda sola.
 */
export function PainSheet({ sessionId, moment, zones, existing, during }: { sessionId: string; moment: Moment; zones: Zone[]; existing: Record<string, number>; during: Record<string, number> | null }) {
  const router = useRouter();
  const [value, setValue] = useState<Record<string, number>>(existing);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save(zonesToSave: Record<string, number>) {
    setBusy(true);
    try {
      const r = await sendOrQueue(`/api/training/sessions/${sessionId}/pain`, { moment, zones: zonesToSave, savedAt: Date.now() }, `Dolor ${MOMENT_LABEL[moment].toLowerCase()}`, "POST", { idempotent: true });
      if (r === "queued") setQueued(true);
      else {
        setSaved(true);
        toast.success("Anotado");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }
  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? "Zona";
  return (
    <div className="grid gap-4" data-testid="pain-sheet">
      {during && Object.keys(during).length ? (
        <p className="text-sm text-muted-foreground" data-testid="pain-during-ref">
          Durante la sesión: {Object.entries(during).map(([id, v]) => `${zoneName(id)} ${v}/10`).join(" · ")}
        </p>
      ) : null}
      <PainChips
        zones={zones}
        value={value}
        onChange={(v) => {
          setValue(v);
          // 1 toque: guarda al marcar (cada marca reenvía el estado completo; el último gana)
          void save(v);
        }}
      />
      {saved ? (
        <p role="status" data-testid="pain-saved" className="text-sm">
          Anotado. Puedes cambiar otra zona o volver a la sesión.
        </p>
      ) : null}
      {queued ? (
        <p role="status" data-testid="pain-queued" className="rounded-md border border-dashed p-2 text-sm text-muted-foreground">
          Sin conexión: queda guardado en el móvil y se enviará solo al volver la cobertura.
        </p>
      ) : null}
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" disabled={busy} onClick={() => { router.push(`/training/${sessionId}`); router.refresh(); }}>
        Volver a la sesión
      </Button>
    </div>
  );
}

export type { SessionPainView };
