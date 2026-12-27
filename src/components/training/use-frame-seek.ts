"use client";

import { useCallback, useRef, useState } from "react";

import { type Frames, frameAt, frameTime } from "@/lib/training/video-cut";

/** v3.16 V1 · Avance por fotogramas con sus tiempos reales. Un solo `seek` en curso: al acabar se aplica el último pedido. */
export function useFrameSeek(frames: Frames | null) {
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState(0);
  const target = useRef(0);
  const seeking = useRef(false);

  const apply = useCallback(() => {
    const v = video.current;
    if (!v || !frames) return;
    const t = frameTime(frames, target.current);
    if (Math.abs(v.currentTime - t) < 1e-4) return;
    seeking.current = true;
    v.currentTime = t;
  }, [frames]);

  const seek = useCallback(
    (n: number) => {
      if (!frames) return;
      const f = Math.max(0, Math.min(frames.times.length - 1, n));
      video.current?.pause();
      target.current = f;
      setFrame(f);
      if (!seeking.current) apply();
    },
    [apply, frames],
  );

  const onSeeked = useCallback(() => {
    seeking.current = false;
    if (video.current?.paused) apply();
  }, [apply]);

  /** Mientras se reproduce, el contador sigue al vídeo. */
  const follow = useCallback(() => {
    const v = video.current;
    if (!v || !frames || seeking.current) return;
    const f = frameAt(frames.times, v.currentTime);
    target.current = f;
    setFrame(f);
  }, [frames]);

  return { video, frame, seek, onSeeked, follow };
}
