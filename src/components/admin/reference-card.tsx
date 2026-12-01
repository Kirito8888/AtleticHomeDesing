"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatInt } from "@/lib/format";

type Counts = Record<string, { pending: number; draft: number; reviewed: number }>;
type Draft = { id: string; source: string; name: string; originalName: string | null };
type Props = { counts: Counts; versions: Array<{ source: string; version: string | null; foods: number }>; drafts: Draft[] };

const LABEL: Record<string, string> = { ciqual: "ANSES-CIQUAL", usda: "USDA FoodData Central" };

/** v3.4 NC1B · Alimentos de laboratorio (CIQUAL/USDA): estado de la importación y revisión de nombres en español. */
export function ReferenceCard({ counts, versions, drafts }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const total = versions.reduce((a, v) => a + v.foods, 0);

  const review = async (id: string, body: { action: "accept" | "edit" | "revert"; name?: string }) => {
    try {
      await api(`/api/admin/reference-foods/${id}`, { method: "PATCH", body });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-3 text-sm">
      {total === 0 ? (
        <p>Aún no hay alimentos de laboratorio. Se importan desde el servidor (una vez, y cuando quieras actualizarlos):</p>
      ) : (
        <ul className="grid gap-1 text-xs" aria-label="Fuentes de laboratorio">
          {Object.entries(counts).map(([s, c]) => (
            <li key={s} className="flex flex-wrap justify-between gap-2">
              <span>
                {LABEL[s] ?? s} · {versions.filter((v) => v.source === s).map((v) => v.version ?? "—").join(", ")}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {formatInt(c.pending + c.draft + c.reviewed)} · {c.pending} sin traducir · {c.draft} borradores · {c.reviewed} revisados
              </span>
            </li>
          ))}
        </ul>
      )}
      <code className="block overflow-x-auto rounded bg-muted px-2 py-1.5 text-xs">docker compose --profile tools run --rm migrate npx tsx scripts/nutrition/import-reference.mts --dry-run</code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="min-h-11 justify-self-start"
        disabled={busy || total === 0}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ translated: number; pending: number }>("/api/admin/reference-foods", { method: "POST", body: { max: 50 } });
            toast.success(`${r.translated} nombres traducidos como borrador; quedan ${r.pending} sin traducir`);
            router.refresh();
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Traducir nombres con la IA local
      </Button>
      {drafts.length ? (
        <ul className="grid gap-3" aria-label="Nombres por revisar">
          {drafts.map((d) => (
            <li key={d.id} className="grid gap-1.5 rounded-md border p-2">
              <span className="text-xs text-muted-foreground">Original: {d.originalName}</span>
              <Input aria-label={`Nombre en español de ${d.originalName}`} value={edits[d.id] ?? d.name} onChange={(e) => setEdits((m) => ({ ...m, [d.id]: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" size="sm" className="min-h-11" onClick={() => void review(d.id, edits[d.id] && edits[d.id] !== d.name ? { action: "edit", name: edits[d.id] } : { action: "accept" })}>
                  Aceptar
                </Button>
                <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => void review(d.id, { action: "revert" })}>
                  Volver al original
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-muted-foreground">Nombres en español: traducción automática con la IA local, siempre como borrador hasta que lo aceptes. Sin IA local se queda el nombre original.</p>
    </div>
  );
}
