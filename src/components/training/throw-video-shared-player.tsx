"use client";

import { useEffect, useState } from "react";

import { Chips } from "@/components/form/chips";
import { FrameControls } from "@/components/training/frame-controls";
import { VideoComments } from "@/components/training/throw-video-comments";
import { useVideoSlot } from "@/components/training/throw-video-slot";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatNum } from "@/lib/format";
import { COMMENT_MAX, type VideoCommentView } from "@/lib/training/throw-video";
import { frameAt } from "@/lib/training/video-cut";

const SPEEDS = [
  { value: 1, label: "1×" },
  { value: 0.5, label: "½" },
  { value: 0.25, label: "¼" },
  { value: 0.125, label: "⅛" },
];

/** v3.28 · Visor de la entrenadora: cámara lenta, fotograma a fotograma y comentar en un momento. Sin descarga ni menú del vídeo. */
export default function SharedPlayer({ id, name, comments, onSend, onDelete }: { id: string; name: string; comments: VideoCommentView[]; onSend: (body: string, atMs: number | null) => Promise<boolean>; onDelete: (id: string) => void }) {
  const slot = useVideoSlot(id, true);
  const { video, clip, ready, frame, seek, follow } = slot;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.25);
  const [text, setText] = useState("");
  const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let raf = requestAnimationFrame(function tick() {
      follow();
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [playing, follow]);

  function toggle() {
    const v = video.current;
    if (!v || !clip) return;
    if (!v.paused) return seek(frame);
    v.playbackRate = speed;
    if (frame >= clip.times.length - 1) v.currentTime = 0;
    v.play().catch(() => undefined);
  }
  const seconds = clip?.times[frame] ?? 0;
  const timed = ready && !whole;
  async function send() {
    if (playing) seek(frame);
    setBusy(true);
    if (await onSend(text.trim(), timed ? Math.round(seconds * 1000) : null)) setText("");
    setBusy(false);
  }

  return (
    <div className="grid gap-4" data-testid="shared-player">
      {slot.error ? <p role="status" className="rounded-md border p-3 text-sm">{slot.error}</p> : null}
      {!slot.src && !slot.error ? <p role="status" className="text-sm">Cargando el vídeo…</p> : null}
      {slot.src && clip && !slot.error ? (
        <div className="grid gap-3">
          <video
            ref={video}
            src={slot.src}
            playsInline
            muted
            loop
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
            controlsList="nodownload noremoteplayback"
            onContextMenu={(e) => e.preventDefault()}
            onLoadedData={(e) => slot.onLoaded(e.currentTarget)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onSeeked={slot.onSeeked}
            onError={slot.onError}
            className="max-h-[70vh] w-full rounded-md bg-black object-contain select-none [-webkit-touch-callout:none]"
            aria-label={name}
          />
          <FrameControls frame={frame} total={clip.times.length} seconds={seconds} disabled={!ready} onSeek={seek} />
          <Chips
            label="Velocidad"
            options={SPEEDS}
            value={speed}
            onChange={(v) => {
              if (!v) return;
              setSpeed(v);
              if (video.current) video.current.playbackRate = v;
            }}
          />
          <Button type="button" className="min-h-11" disabled={!ready} onClick={toggle}>
            {playing ? "Pausar" : "Reproducir"}
          </Button>
        </div>
      ) : null}
      <VideoComments items={comments} busy={busy} onSeek={ready && clip ? (ms) => seek(frameAt(clip.times, ms / 1000 + 1e-3)) : undefined} onDelete={onDelete} />
      <div className="grid gap-2">
        <label className="grid gap-1 text-sm">
          Comentario
          <Textarea value={text} maxLength={COMMENT_MAX} rows={3} onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">Solo técnica: no escribas datos de salud. Tu atleta lo lee, pero aquí no se responde.</p>
        {ready ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 shrink-0" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
            Es sobre el vídeo entero
          </label>
        ) : null}
        <Button type="button" className="min-h-11" variant="outline" disabled={busy || !text.trim()} onClick={() => void send()}>
          {timed ? `Comentar en el ${formatNum(seconds, 2)} s` : "Comentar"}
        </Button>
      </div>
    </div>
  );
}
