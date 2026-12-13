"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { PainChips } from "@/components/training/pain-chips";
import { closeBody, prefilledRir } from "@/components/training/session-close-body";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendOrQueue } from "@/lib/offline/outbox";
import type { Zone } from "@/lib/recovery/morning";
import type { SessionFormInitial } from "@/lib/training/form-initial";
import { THROW_KIND_LABEL, THROW_KINDS, type ThrowKind } from "@/lib/training/throw-count";

const SRPE = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
const RIR = Array.from({ length: 6 }, (_, i) => ({ value: i, label: String(i) }));

const num = (s: string): number | null => {
  const n = Number(s.replace(",", "."));
  return s.trim() === "" || !Number.isFinite(n) || n < 0 ? null : Math.round(n);
};

/**
 * v3.8 AT6 · Cerrar una sesión planificada en pocos toques: sRPE, RIR real por ejercicio (prerrellenado con el del plan),
 * lanzamientos por tipo (prerrellenados), vídeo contado (plegado) y dolor «durante» por zona (nunca prerrellenado: sin
 * tocar = sin dato). Sin red queda en la bandeja con `clientKey` y se manda sola, una vez.
 */
export function SessionClose({
  sessionId,
  initial,
  bodyWeightKg,
  exerciseNames,
  zones,
  alreadyDone,
}: {
  sessionId: string;
  initial: SessionFormInitial;
  bodyWeightKg: number | null;
  exerciseNames: Record<string, string>;
  zones: Zone[];
  alreadyDone: boolean;
}) {
  const router = useRouter();
  const blocks = useMemo(() => {
    const seen = new Set<string>();
    return (initial.blocks ?? []).filter((b) => !seen.has(b.exerciseId) && seen.add(b.exerciseId));
  }, [initial.blocks]);
  const [rpe, setRpe] = useState<number | null>(initial.rpe);
  const [rir, setRir] = useState<Record<string, number | null>>(() => prefilledRir(initial.blocks ?? []));
  const [quick, setQuick] = useState<Partial<Record<ThrowKind, string>>>(() => Object.fromEntries(THROW_KINDS.filter((k) => initial.technical?.quickCounts?.[k] != null).map((k) => [k, String(initial.technical!.quickCounts![k])])));
  const [video, setVideo] = useState({ total: initial.technical?.videoTotal != null ? String(initial.technical.videoTotal) : "", elbow: initial.technical?.videoElbowOk != null ? String(initial.technical.videoElbowOk) : "", head: initial.technical?.videoHeadOk != null ? String(initial.technical.videoHeadOk) : "" });
  const [pain, setPain] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const hasTechnical = Boolean(initial.technical) && (initial.type === "TECHNICAL" || initial.mixed);

  async function close() {
    const quickCounts = hasTechnical ? Object.fromEntries(THROW_KINDS.map((k) => [k, num(quick[k] ?? "")])) : undefined;
    const body = alreadyDone ? {} : closeBody(
      initial,
      { rpe, rirByExercise: rir, quickCounts, ...(hasTechnical ? { videoTotal: num(video.total), videoElbowOk: num(video.elbow), videoHeadOk: num(video.head) } : {}) },
      { bodyWeightKg },
    );
    if (typeof body === "string") return toast.error(body);
    setBusy(true);
    try {
      const r = await sendOrQueue(`/api/training/sessions/${sessionId}/close`, { session: body, zones: pain, savedAt: Date.now() }, initial.title || "Cierre de sesión", "POST", { idempotent: true });
      if (r === "queued") {
        setQueued(true);
        toast.success("Sin conexión: el cierre queda guardado en el móvil y se enviará solo");
      } else {
        toast.success("Sesión cerrada");
        router.push(`/training/${sessionId}`);
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cerrar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5" data-testid="session-close">
      {alreadyDone ? <p className="text-sm text-muted-foreground">Esta sesión ya está cerrada: aquí solo se anota el dolor.</p> : null}
      {!alreadyDone ? (
        <Field label="Esfuerzo de la sesión (sRPE, 1 a 10)">
          <Chips label="Esfuerzo de la sesión" options={SRPE} value={rpe} onChange={setRpe} allowDeselect />
        </Field>
      ) : null}
      {!alreadyDone && blocks.length ? (
        <section className="grid gap-3" aria-labelledby="close-rir">
          <h2 id="close-rir" className="text-sm font-semibold">RIR real (prerrellenado con el del plan)</h2>
          {blocks.map((b) => (
            <Field key={b.exerciseId} label={exerciseNames[b.exerciseId] ?? "Ejercicio"} hint={rir[b.exerciseId] != null && b.sets.some((s) => s.planRir === rir[b.exerciseId]) ? "Del plan" : undefined}>
              <Chips label={`RIR real en ${exerciseNames[b.exerciseId] ?? "el ejercicio"}`} options={RIR} value={rir[b.exerciseId] ?? null} onChange={(v) => setRir((m) => ({ ...m, [b.exerciseId]: v }))} allowDeselect />
            </Field>
          ))}
        </section>
      ) : null}
      {!alreadyDone && hasTechnical ? (
        <section className="grid gap-3" aria-labelledby="close-throws">
          <h2 id="close-throws" className="text-sm font-semibold">Lanzamientos por tipo</h2>
          <div className="grid grid-cols-2 gap-2">
            {THROW_KINDS.map((k) => (
              <Field key={k} label={THROW_KIND_LABEL[k]} htmlFor={`q-${k}`}>
                <Input id={`q-${k}`} inputMode="numeric" className="min-h-11" value={quick[k] ?? ""} onChange={(e) => setQuick((q) => ({ ...q, [k]: e.target.value }))} />
              </Field>
            ))}
          </div>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Vídeo contado</summary>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Revisados" htmlFor="v-total"><Input id="v-total" inputMode="numeric" className="min-h-11" value={video.total} onChange={(e) => setVideo((v) => ({ ...v, total: e.target.value }))} /></Field>
              <Field label="Codo bien" htmlFor="v-elbow"><Input id="v-elbow" inputMode="numeric" className="min-h-11" value={video.elbow} onChange={(e) => setVideo((v) => ({ ...v, elbow: e.target.value }))} /></Field>
              <Field label="Cabeza bien" htmlFor="v-head"><Input id="v-head" inputMode="numeric" className="min-h-11" value={video.head} onChange={(e) => setVideo((v) => ({ ...v, head: e.target.value }))} /></Field>
            </div>
          </details>
        </section>
      ) : null}
      <section className="grid gap-3" aria-labelledby="close-pain">
        <h2 id="close-pain" className="text-sm font-semibold">Dolor durante la sesión</h2>
        <PainChips zones={zones} value={pain} onChange={setPain} />
      </section>
      {queued ? (
        <p role="status" data-testid="close-queued" className="rounded-md border border-dashed p-2 text-sm text-muted-foreground">
          Sin conexión: el cierre queda guardado en el móvil y se enviará solo al volver la cobertura.
        </p>
      ) : null}
      <Button type="button" className="min-h-11 justify-self-start" data-testid="close-submit" disabled={busy || queued} onClick={close}>
        {alreadyDone ? "Guardar el dolor" : "Cerrar sesión"}
      </Button>
    </div>
  );
}
