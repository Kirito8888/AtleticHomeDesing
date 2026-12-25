"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

/** v3.11 E11 · Retención de fichas archivadas: el plazo lo pone la entrenadora (sin valor de partida) y la app solo avisa, nunca borra. */
export function FichaRetention({ months, due }: { months: number | null; due: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [v, setV] = useState(months === null ? "" : String(months));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { fichaRetentionMonths: v.trim() ? Number(v) : null } });
      toast.success(v.trim() ? "Plazo guardado" : "Aviso desactivado");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 grid gap-3">
      {due.length ? (
        <section role="status" aria-label="Fichas que revisar" data-testid="retention-due" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <h2 className="font-medium">Archivadas hace más de {months} {months === 1 ? "mes" : "meses"}</h2>
          <p>Si ya no necesitas sus datos, bórralas (puedes exportarlas antes).</p>
          <ul>
            {due.map((f) => (
              <li key={f.id}>
                <Link href={`/coach/athletes/${f.id}`} className="inline-flex min-h-11 items-center underline underline-offset-2">{f.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <details className="rounded-lg border px-3 text-sm" data-testid="retention-config">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Retención de fichas archivadas</summary>
        <form
          className="grid gap-2 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1">
            Avisarme a los (meses)
            <Input type="number" inputMode="numeric" min={1} max={120} step={1} value={v} onChange={(e) => setV(e.target.value)} className="h-11" />
          </label>
          <p className="text-xs text-muted-foreground">Vacío = sin aviso. Los datos no deben guardarse más tiempo del necesario: el plazo lo decides tú. La app avisa, no borra nada sola.</p>
          <Button type="submit" variant="outline" disabled={busy} className="h-11">Guardar plazo</Button>
        </form>
      </details>
    </div>
  );
}
