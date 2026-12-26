"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

/** Un plazo de la entrenadora (en sus preferencias, sin valor de partida): vacío = sin aviso. */
export function PrefNumber({ pref, value, max, title, label, help, submit, testId }: { pref: "fichaRetentionMonths" | "fichaNoLogDays"; value: number | null; max: number; title: string; label: string; help: string; submit: string; testId: string }) {
  const router = useRouter();
  const [v, setV] = useState(value === null ? "" : String(value));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { [pref]: v.trim() ? Number(v) : null } });
      toast.success(v.trim() ? "Plazo guardado" : "Aviso desactivado");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="rounded-lg border px-3 text-sm" data-testid={testId}>
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">{title}</summary>
      <form
        className="grid gap-2 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="grid gap-1">
          {label}
          <Input type="number" inputMode="numeric" min={1} max={max} step={1} value={v} onChange={(e) => setV(e.target.value)} className="h-11" />
        </label>
        <p className="text-xs text-muted-foreground">{help}</p>
        <Button type="submit" variant="outline" disabled={busy} className="h-11">{submit}</Button>
      </form>
    </details>
  );
}
