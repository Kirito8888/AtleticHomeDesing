"use client";

// v3.26 · Tablón del club: el staff publica; nadie responde.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { NOTICE_MAX } from "@/lib/clubs/club-rules";
import { formatDateTime } from "@/lib/format";

export function NoticeBoard({ orgId, notices, staff }: { orgId: string; notices: Array<{ id: string; body: string; createdAt: string }>; staff: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const item = (n: (typeof notices)[number]) => (
    <li key={n.id} className="rounded-md border p-3 text-sm">
      <p className="whitespace-pre-wrap break-words">{n.body}</p>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{formatDateTime(n.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
        {staff ? (
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={busy}
            aria-label={`Borrar el aviso «${n.body.slice(0, 40)}»`}
            onClick={async () => (await confirmDialog({ title: "¿Borrar el aviso?", confirmLabel: "Borrar", destructive: true })) && run(() => api(`/api/clubs/${orgId}/notices/${n.id}`, { method: "DELETE" }))}
          >
            Borrar
          </Button>
        ) : null}
      </div>
    </li>
  );
  return (
    <>
      {notices.length ? <ul className="grid gap-2">{notices.slice(0, 2).map(item)}</ul> : <p className="text-sm text-muted-foreground">Sin avisos.</p>}
      {notices.length > 2 ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Avisos anteriores ({notices.length - 2})</summary>
          <ul className="grid gap-2">{notices.slice(2).map(item)}</ul>
        </details>
      ) : null}
      {staff ? (
        <details className="rounded-md border">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Publicar un aviso</summary>
          <form
            className="grid gap-2 p-3 pt-0"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => api(`/api/clubs/${orgId}/notices`, { body: { body } }))) setBody("");
            }}
          >
            <label className="grid gap-1 text-xs text-muted-foreground">
              Aviso (lo ve todo el club; sin datos de salud ni de otras personas)
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={NOTICE_MAX} rows={3} />
            </label>
            <Button type="submit" className="min-h-11" disabled={busy}>
              Publicar
            </Button>
          </form>
        </details>
      ) : null}
    </>
  );
}
