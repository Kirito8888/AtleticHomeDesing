"use client";

import { useEffect, useState } from "react";

import { Chips } from "@/components/form/chips";
import { FrameControls } from "@/components/training/frame-controls";
import { ThrowVideoMeasure, type VideoMarks } from "@/components/training/throw-video-measure";
import { VideoComments } from "@/components/training/throw-video-comments";
import { useFrameSeek } from "@/components/training/use-frame-seek";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { purgePrivateCaches } from "@/lib/offline/private-cache";
import { type VideoCommentView, VIDEO_MISSING } from "@/lib/training/throw-video";
import { frameAt, type OpenClip, openClip, visibleClip } from "@/lib/training/video-cut";

const SPEEDS = [
  { value: 1, label: "1×" },
  { value: 0.5, label: "½" },
  { value: 0.25, label: "¼" },
  { value: 0.125, label: "⅛" },
];

/** v3.16 V1 · Cámara lenta y fotograma a fotograma. Se descarga entero (cifrado en el servidor) y se libera al cerrar. */
export default function ThrowVideoViewer({ id, name, javelin, comments, marks, onMarks, onClose }: { id: string; name: string; javelin: boolean; comments: VideoCommentView[]; marks: VideoMarks; onMarks: (m: Partial<VideoMarks>) => void; onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [clip, setClip] = useState<OpenClip | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.25);
  const [note, setNote] = useState("");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [painted, setPainted] = useState(0); // la lupa se repinta al llegar cada fotograma
  const { video, frame, seek, onSeeked, follow } = useFrameSeek(clip);

  useEffect(() => {
    const ctl = new AbortController();
    let url: string | null = null;
    (async () => {
      const res = await fetch(`/api/training/throw-videos/${id}`, { signal: ctl.signal });
      if (res.status === 401) void purgePrivateCaches();
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        return setNote(data.code === "video_missing" ? VIDEO_MISSING : (data.error ?? `Error ${res.status}`));
      }
      const blob = await res.blob();
      const c = await openClip(blob);
      if (ctl.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setClip(c);
      setSrc(url);
    })().catch((e: Error) => {
      if (!ctl.signal.aborted) setNote(e instanceof TypeError ? "Sin conexión: el vídeo no se guarda en el móvil." : e.message);
    });
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  // Mientras reproduce, el contador sigue a la imagen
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
    v.play().catch(() => setNote("El navegador no ha podido reproducir el vídeo."));
  }

  async function close() {
    if (dirty && !(await confirmDialog({ title: "¿Cerrar sin guardar?", description: "La última marca todavía no se ha guardado.", confirmLabel: "Cerrar", destructive: true }))) return;
    onClose();
  }

  return (
    <div className="grid gap-3 rounded-md border p-3" data-testid="video-viewer">
      {note ? <p role="status" className="text-sm">{note}</p> : null}
      {!src && !note ? <p role="status" className="text-sm">Cargando el vídeo…</p> : null}
      {src && clip ? (
        <>
          <ThrowVideoMeasure id={id} clip={clip} video={video} size={size} frame={frame} seek={seek} painted={painted} active={measuring && ready} javelin={javelin} marks={marks} onMarks={onMarks} onDirty={setDirty}>
          <video
            ref={video}
            src={src}
            playsInline
            muted
            loop
            preload="auto"
            onLoadedData={(e) => {
              const { duration: d, videoWidth: w, videoHeight: h } = e.currentTarget;
              setSize({ w, h });
              setClip((c) => c && visibleClip(c, d));
              setReady(true);
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onSeeked={() => {
              onSeeked();
              setPainted((n) => n + 1);
            }}
            onError={() => setNote("Este navegador no puede reproducir el vídeo (HEVC del iPhone): míralo desde el móvil o descárgalo.")}
            className={size ? "block size-full rounded-md bg-black object-contain" : "max-h-[70vh] w-full rounded-md bg-black object-contain"}
            aria-label={name}
          />
          </ThrowVideoMeasure>
          {measuring ? null : (
          <>
          <FrameControls frame={frame} total={clip.times.length} seconds={clip.times[frame]} disabled={!ready} onSeek={seek} />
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
          <VideoComments items={comments} onSeek={ready ? (ms) => seek(frameAt(clip.times, ms / 1000 + 1e-3)) : undefined} />
          </>
          )}
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {src ? (
          <>
            {measuring ? null : (
              <Button type="button" className="min-h-11 flex-1" disabled={!ready} onClick={toggle}>
                {playing ? "Pausar" : "Reproducir"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              aria-pressed={measuring}
              disabled={!ready}
              onClick={() => {
                seek(frame); // se mide siempre en pausa
                setMeasuring(!measuring);
              }}
            >
              {measuring ? "Terminar de medir" : "Medir"}
            </Button>
            <Button variant="outline" className="min-h-11" asChild>
              <a href={src} download={`${name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.mp4`}>
                Descargar
              </a>
            </Button>
          </>
        ) : null}
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void close()}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
