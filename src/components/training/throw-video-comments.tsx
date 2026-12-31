"use client";

import { Button } from "@/components/ui/button";
import { formatDateTime, formatNum } from "@/lib/format";
import type { VideoCommentView } from "@/lib/training/throw-video";

/** v3.28 · Comentarios de la entrenadora sobre un vídeo. Sin respuestas. Con `onSeek`, el momento lleva a su fotograma. */
export function VideoComments({ items, busy = false, onSeek, onDelete }: { items: VideoCommentView[]; busy?: boolean; onSeek?: (ms: number) => void; onDelete?: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <ul className="grid gap-2 text-sm" aria-label="Comentarios del vídeo">
      {items.map((c) => (
        <li key={c.id} className="grid gap-1 rounded-md border border-primary/40 bg-primary/5 p-2">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{c.mine ? "Tú" : c.author}</span> · {formatDateTime(c.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            {c.atMs !== null && !onSeek ? ` · en el ${formatNum(c.atMs / 1000, 2)} s` : ""}
          </p>
          <p className="break-words whitespace-pre-wrap">{c.body}</p>
          {(c.atMs !== null && onSeek) || onDelete ? (
            <div className="flex flex-wrap gap-2">
              {c.atMs !== null && onSeek ? (
                <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => onSeek(c.atMs!)}>
                  Ir al {formatNum(c.atMs / 1000, 2)} s
                </Button>
              ) : null}
              {onDelete ? (
                <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={busy} aria-label={`Borrar comentario: ${c.body.slice(0, 40)}`} onClick={() => onDelete(c.id)}>
                  Borrar
                </Button>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
