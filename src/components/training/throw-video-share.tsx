"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { formatDate } from "@/lib/format";
import type { ShareOptions, VideoShareView } from "@/lib/training/throw-video";

/** v3.28 · Compartir este vídeo, y solo este, con mi entrenador/a. La casilla nunca nace marcada; dejar de compartir es un toque. */
export function ThrowVideoShare({ label, shares, options, busy, onShare, onStop }: { label: string; shares: VideoShareView[]; options: ShareOptions; busy: boolean; onShare: (coachId: string) => void; onStop: (coachId: string) => void }) {
  const free = options.coaches.filter((c) => !shares.some((s) => s.coachId === c.id));
  const [picked, setPicked] = useState("");
  const [ok, setOk] = useState(false);
  const coach = free.length === 1 ? free[0].id : free.some((c) => c.id === picked) ? picked : "";
  return (
    <section className="grid gap-3 rounded-md border p-3 text-sm" aria-label={`Compartir vídeo, ${label}`} data-testid="video-share">
      {shares.map((s) => (
        <div key={s.coachId} className="flex flex-wrap items-center justify-between gap-2">
          <p>
            Compartido con <strong>{s.name}</strong> desde el {formatDate(s.since)}
          </p>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} aria-label={`Dejar de compartir con ${s.name}`} onClick={() => onStop(s.coachId)}>
            Dejar de compartir
          </Button>
        </div>
      ))}
      {free.length ? (
        <>
          {free.length > 1 ? (
            <Select aria-label="Con quién" value={coach} onChange={(e) => { setPicked(e.target.value); setOk(false); }}>
              <option value="">Con quién…</option>
              {free.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          ) : (
            <p>
              Solo este vídeo, con <strong>{free[0].name}</strong>.
            </p>
          )}
          <p className="text-xs text-muted-foreground">{options.text}</p>
          <label className="flex min-h-11 items-start gap-2 py-2">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            <span>Doy mi consentimiento para compartir este vídeo.</span>
          </label>
          <Button type="button" className="min-h-11" disabled={busy || !ok || !coach} onClick={() => onShare(coach)}>
            Compartir este vídeo
          </Button>
        </>
      ) : null}
    </section>
  );
}
