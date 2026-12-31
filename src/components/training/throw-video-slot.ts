"use client";

import { useEffect, useState } from "react";

import { useFrameSeek } from "@/components/training/use-frame-seek";
import { purgePrivateCaches } from "@/lib/offline/private-cache";
import { PLAYER_HEADER, VIDEO_MISSING } from "@/lib/training/throw-video";
import { type OpenClip, openClip, visibleClip } from "@/lib/training/video-cut";

/**
 * v3.17 V2 · Un vídeo de la comparación: se descarga, se leen sus fotogramas y se avanza por ellos.
 * v3.28 · `shared`: el que me han compartido (`id` es el de la compartición); solo vive en memoria mientras se ve.
 */
export function useVideoSlot(id: string, shared = false) {
  const [src, setSrc] = useState<string | null>(null);
  const [clip, setClip] = useState<OpenClip | null>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState("");
  const seeker = useFrameSeek(clip);

  useEffect(() => {
    const ctl = new AbortController();
    let url: string | null = null;
    (async () => {
      const res = await fetch(shared ? `/api/coach/videos/${id}` : `/api/training/throw-videos/${id}`, { signal: ctl.signal, headers: shared ? { [PLAYER_HEADER]: "1" } : undefined });
      if (res.status === 401) void purgePrivateCaches();
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        return setError(data.code === "video_missing" ? VIDEO_MISSING : (data.error ?? `Error ${res.status}`));
      }
      const blob = await res.blob();
      const c = await openClip(blob);
      if (ctl.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setClip(c);
      setSrc(url);
    })().catch((e: Error) => {
      if (!ctl.signal.aborted) setError(e instanceof TypeError ? "Sin conexión: el vídeo no se guarda en el móvil." : e.message);
    });
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, shared]);

  return {
    ...seeker,
    src,
    clip,
    size,
    error,
    ready,
    onLoaded(v: HTMLVideoElement) {
      setClip((c) => c && visibleClip(c, v.duration));
      setSize({ w: v.videoWidth, h: v.videoHeight });
      setReady(true);
    },
    onError: () => setError(shared ? "Este navegador no puede reproducir el vídeo (HEVC del iPhone): ábrelo desde un iPhone, un iPad o un Mac." : "Este navegador no puede reproducir el vídeo (HEVC del iPhone): míralo desde el móvil o descárgalo."),
  };
}

export type VideoSlot = ReturnType<typeof useVideoSlot>;
