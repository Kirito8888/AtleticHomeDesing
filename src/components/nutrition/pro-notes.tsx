"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";

type Note = { id: string; text: string; updatedAt: string };

/** v3.6 NC14 · Notas privadas de la profesional sobre la clienta: solo las ve ella; la clienta no tiene ninguna vía para leerlas. */
export function ProNotes({ clientId, initial }: { clientId: string; initial: Note[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      setText("");
      setEditing(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message, { duration: 10_000 });
    } finally {
      setBusy(false);
    }
  }
  const base = `/api/coach/athletes/${clientId}/notes`;
  return (
    <section className="mt-4 grid gap-2 rounded-md border p-3 text-sm" aria-label="Notas privadas" data-testid="pro-notes">
      <h2 className="font-semibold">Notas privadas</h2>
      <p className="text-xs text-muted-foreground">Solo las ves tú. La clienta no las ve y no salen en ninguna exportación.</p>
      <label htmlFor="pro-note-text" className="text-xs font-medium">
        {editing ? "Editar nota" : "Nueva nota"}
      </label>
      <Textarea id="pro-note-text" value={text} maxLength={2000} rows={3} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy || !text.trim()}
          onClick={() => run(() => (editing ? api(`${base}/${editing}`, { method: "PATCH", body: { text } }) : api(base, { body: { text } })), editing ? "Nota guardada" : "Nota añadida")}
        >
          {editing ? "Guardar cambios" : "Añadir nota"}
        </Button>
        {editing ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => { setEditing(null); setText(""); }}>
            Cancelar
          </Button>
        ) : null}
      </div>
      {initial.length ? (
        <ul className="grid gap-2">
          {initial.map((n) => (
            <li key={n.id} className="rounded-md border p-2" data-testid="pro-note">
              <p className="whitespace-pre-wrap">{n.text}</p>
              <div className="mt-1 flex gap-1">
                <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { setEditing(n.id); setText(n.text); }}>
                  Editar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11"
                  onClick={async () => {
                    if (await confirmDialog({ title: "¿Borrar esta nota?", description: "No se puede deshacer.", confirmLabel: "Borrar", destructive: true })) await run(() => api(`${base}/${n.id}`, { method: "DELETE" }), "Nota borrada");
                  }}
                >
                  Borrar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Aún no hay notas.</p>
      )}
    </section>
  );
}
