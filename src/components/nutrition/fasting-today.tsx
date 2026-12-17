"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { formatTime as hm } from "@/lib/format";
import { formatElapsed } from "@/lib/nutrition/fasting-format";

type Status = { state: "ACTIVE"; startAt: string | Date; targetMinutes: number; elapsedMin: number; plannedEndAt: string | Date; reached: boolean } | { state: "PLANNED"; startAt: string | Date; targetMinutes: number; plannedEndAt: string | Date; started: boolean };

/** v3.5 NC7 · Estado del ayuno en «Hoy». Solo se pinta si hay uno activo o previsto (y nunca a menores: lo decide el servidor). */
export function FastingToday({ status, activeId }: { status: Status; activeId: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 grid gap-2 border-t pt-3 text-sm" data-testid="today-fasting">
      {status.state === "ACTIVE" ? (
        <>
          <p>Ayuno: <strong>{formatElapsed(status.elapsedMin)}</strong> de {formatElapsed(status.targetMinutes)} · fin {hm(status.plannedEndAt)}{status.reached ? " · objetivo cumplido" : ""}</p>
          {activeId ? <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => run(() => api(`/api/nutrition/fasting/${activeId}`, { method: "PATCH", body: { stop: true } }), "Ayuno terminado")}>Terminar ayuno</Button> : null}
        </>
      ) : (
        <>
          <p>Ayuno previsto {hm(status.startAt)} → {hm(status.plannedEndAt)}</p>
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => run(() => api("/api/nutrition/fasting", { method: "POST", body: { targetMinutes: status.targetMinutes } }), "Ayuno empezado")}>Empezar ahora</Button>
        </>
      )}
      <Link href="/nutrition/ayuno" className="flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-2">Ver ayuno</Link>
    </div>
  );
}
