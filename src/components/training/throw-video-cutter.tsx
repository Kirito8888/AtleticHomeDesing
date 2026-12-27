"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Field } from "@/components/form/chips";
import { FrameControls } from "@/components/training/frame-controls";
import { useFrameSeek } from "@/components/training/use-frame-seek";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatNum } from "@/lib/format";
import { purgePrivateCaches } from "@/lib/offline/private-cache";
import { CLIP_MAX_BYTES, CLIP_TOO_BIG, mb, type VideoUsage } from "@/lib/training/throw-video";
import { cutClip, estimateCut, type OpenClip, openClip, visibleClip } from "@/lib/training/video-cut";

const CANNOT = "No se puede cortar este vídeo en este navegador, así que no se ha subido nada.";
const CANNOT_PLAY = `${CANNOT} Suele pasar con el HEVC del iPhone en un ordenador: hazlo desde el móvil o graba en Ajustes › Cámara › Formatos › «Más compatible».`;

/** `fetch` no informa de la subida; con 60 MB y datos móviles hace falta ver que avanza. */
function upload(url: string, clip: Blob, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.setRequestHeader("content-type", "video/mp4");
    x.responseType = "json";
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onerror = () => reject(new Error("Se cortó la conexión. El trozo sigue aquí: vuelve a intentarlo."));
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resolve();
      if (x.status === 401) void purgePrivateCaches();
      const msg = (x.response as { error?: string } | null)?.error;
      // Sin JSON y 413: lo ha rechazado el proxy del servidor, no la app
      reject(new Error(msg ?? (x.status === 413 ? "El servidor no admite ficheros tan grandes (límite del proxy). Avisa a quien lo administra." : `Error ${x.status}`)));
    };
    x.send(clip);
  });
}

/** v3.16 V1 · Elegir vídeo, marcar inicio y fin, y subir **solo ese trozo**. Se carga en diferido. */
export default function ThrowVideoCutter({ attemptId, onDone, onCancel }: { attemptId: string; onDone: () => void; onCancel: () => void }) {
  const [file, setFile] = useState<{ blob: File; src: string } | null>(null);
  const [raw, setRaw] = useState<OpenClip | null>(null);
  const [playable, setPlayable] = useState<number | null>(null); // duración según el reproductor; null = aún sin imagen
  const [marks, setMarks] = useState<{ start: number | null; end: number | null }>({ start: null, end: null });
  const [usage, setUsage] = useState<VideoUsage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const picked = useRef(0);
  const canPlay = playable != null;
  const clip = useMemo(() => (raw && playable != null ? visibleClip(raw, playable) : raw), [raw, playable]);
  const { video, frame, seek, onSeeked } = useFrameSeek(clip);

  useEffect(() => {
    api<VideoUsage>("/api/training/throw-videos").then(setUsage, () => undefined);
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.src); }, [file]);
  // Sin imagen en 15 s: el navegador no sabe descodificarlo (Safari a veces ni avisa)
  useEffect(() => {
    if (!file || canPlay || error) return;
    const t = setTimeout(() => setError(CANNOT_PLAY), 15_000);
    return () => clearTimeout(t);
  }, [file, canPlay, error]);

  async function pick(blob: File | undefined) {
    if (!blob) return;
    const n = ++picked.current;
    setRaw(null);
    setPlayable(null);
    setMarks({ start: null, end: null });
    setError("");
    setFile({ blob, src: URL.createObjectURL(blob) });
    try {
      const c = await openClip(blob);
      if (n === picked.current) setRaw(c);
    } catch {
      if (n === picked.current) setError(CANNOT);
    }
  }

  const ready = Boolean(clip && canPlay && !error);
  const { start, end } = marks;
  const valid = clip && start != null && end != null && end > start;
  const est = valid ? estimateCut(clip, start, end) : null;
  const tooBig = est != null && est.bytes > CLIP_MAX_BYTES;
  const mark = (k: "start" | "end") => {
    video.current?.pause();
    setMarks((m) => ({ ...m, [k]: frame }));
  };

  async function save() {
    if (!file || !clip || start == null || end == null) return;
    setError("");
    setBusy("Cortando…");
    try {
      let out: Blob;
      try {
        out = await cutClip(file.blob, clip, start, end, (p) => setBusy(`Cortando… ${Math.round(p * 100)} %`));
      } catch {
        throw new Error(CANNOT);
      }
      if (out.size > CLIP_MAX_BYTES) throw new Error(CLIP_TOO_BIG);
      const durationMs = Math.max(1, Math.round(estimateCut(clip, start, end).durationS * 1000));
      await upload(`/api/training/throw-videos?attemptId=${encodeURIComponent(attemptId)}&durationMs=${durationMs}`, out, (p) => setBusy(p < 1 ? `Subiendo… ${Math.round(p * 100)} %` : "Guardando…"));
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }

  return (
    <div className="grid gap-3 rounded-md border p-3" data-testid="video-cutter">
      <Field label="Vídeo del lanzamiento" htmlFor={`v-${attemptId}`} hint="Solo se sube el trozo que marques, no el vídeo entero.">
        <Input id={`v-${attemptId}`} type="file" accept="video/*,video/mp4,video/quicktime" disabled={!!busy} onChange={(e) => void pick(e.target.files?.[0])} />
      </Field>
      {file && !(error && !clip) && error !== CANNOT_PLAY ? (
        <>
          <video
            key={file.src}
            ref={video}
            src={file.src}
            playsInline
            muted
            preload="auto"
            onLoadedData={(e) => setPlayable(e.currentTarget.duration)}
            onError={() => setError(CANNOT_PLAY)}
            onSeeked={onSeeked}
            className="max-h-[60vh] w-full rounded-md bg-black object-contain"
            aria-label="Vídeo elegido"
          />
          {clip && canPlay ? (
            <>
              <FrameControls frame={frame} total={clip.times.length} seconds={clip.times[frame]} disabled={!ready || !!busy} onSeek={seek} />
              <p className="text-sm" data-testid="source-fps">
                {clip.fps ? `El vídeo que ha llegado tiene ${clip.fps} fps y así se guarda.` : "No se han podido medir los fps."}
              </p>
              {clip.fps && clip.fps < 100 ? (
                <p className="text-xs text-muted-foreground">
                  ¿Lo grabaste a cámara lenta y aquí salen menos fps? El iPhone lo ha convertido al elegirlo desde Fotos. En Fotos pulsa Compartir › Guardar en Archivos y elígelo aquí desde Archivos.
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" className="min-h-11" variant={start != null ? "secondary" : "outline"} disabled={!ready || !!busy} onClick={() => mark("start")}>
                  Marcar inicio{start != null ? ` (${start + 1})` : ""}
                </Button>
                <Button type="button" className="min-h-11" variant={end != null ? "secondary" : "outline"} disabled={!ready || !!busy} onClick={() => mark("end")}>
                  Marcar fin{end != null ? ` (${end + 1})` : ""}
                </Button>
              </div>
              <p className="text-sm" aria-live="polite" data-testid="cut-estimate">
                {est
                  ? `Trozo de ${formatNum(est.durationS, 2)} s, unos ${formatNum(mb(est.bytes))} MB.${est.leadS > 0.02 ? ` El fichero lleva además ${formatNum(est.leadS, 2)} s de antes del inicio: no se ven, pero hacen falta para no perder calidad.` : ""}`
                  : start != null && end != null
                    ? "El fin tiene que ir después del inicio."
                    : "Marca el inicio y el fin."}
              </p>
              {tooBig ? <p role="alert" className="text-sm text-destructive">{CLIP_TOO_BIG}.</p> : null}
            </>
          ) : !error ? (
            <p className="text-sm" role="status">Leyendo el vídeo…</p>
          ) : null}
        </>
      ) : null}
      {error ? <p role="alert" className="rounded-md border border-destructive/40 p-2 text-sm">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={!ready || !valid || tooBig || !!busy} onClick={() => void save()}>
          {busy || "Cortar y subir"}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={!!busy} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
      {usage ? (
        <p className="text-sm tabular-nums" data-testid="video-usage">
          Usas {formatNum(mb(usage.usedBytes))} MB de 1 GB{usage.trashBytes ? ` (${formatNum(mb(usage.trashBytes))} MB en la papelera)` : ""}. Máximo 60 MB por trozo.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        <strong>Los vídeos no entran en las copias de seguridad:</strong> si el servidor falla, se pierden. Guarda el original. Se guarda cifrado y sin sonido, y solo lo ves tú. Si sale otra persona, pídele permiso.
      </p>
    </div>
  );
}
