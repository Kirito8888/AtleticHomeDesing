import { type Frames, frameAt } from "@/lib/training/video-cut";

/**
 * v3.17 V2 · Sincronía de dos vídeos por **tiempo real**, nunca por número de fotograma. El reloj común va en segundos
 * reales con la suelta en 0; cada vídeo lo pasa a su tiempo de fichero. `scale` = segundos reales por segundo de fichero:
 * 1 si el fichero va a velocidad real y 30/240 si el iPhone convirtió una grabación a 240 fps en un vídeo a 30.
 */
export type Track = { times: number[]; duration: number; releaseS: number; scale: number };

/** Margen para que un redondeo no enseñe el fotograma anterior (muy por debajo de 4,2 ms, un fotograma a 240 fps). */
const EPS = 5e-4;

export function track(f: Frames, releaseS: number, captureFps: number | null, offsetS = 0): Track {
  const scale = f.fps && captureFps ? f.fps / captureFps : 1;
  return { times: f.times, duration: f.duration, releaseS: releaseS + offsetS / scale, scale };
}

export const toFile = (tr: Track, t: number) => tr.releaseS + t / tr.scale;
export const toReal = (tr: Track, fileS: number) => (fileS - tr.releaseS) * tr.scale;
export const frameOf = (tr: Track, t: number) => frameAt(tr.times, toFile(tr, t) + EPS);
export const playbackRate = (tr: Track, speed: number) => speed / tr.scale;

export function position(tr: Track, t: number): "before" | "in" | "after" {
  if (t < toReal(tr, tr.times[0]) - EPS) return "before";
  return t >= toReal(tr, tr.duration) - EPS ? "after" : "in";
}

/** Lo que dura un fotograma en tiempo real (mediana). */
export function frameGap(tr: Track): number {
  const gaps = tr.times.slice(1).map((t, i) => t - tr.times[i]).sort((a, b) => a - b);
  return (gaps[Math.floor(gaps.length / 2)] ?? tr.duration) * tr.scale;
}

/**
 * Instantes del reloj común: los fotogramas del vídeo más fino y, donde ese no llega, los de los demás. Cada paso va de un
 * instante a otro (no se suman duraciones: no hay deriva).
 */
export function timeline(tracks: Track[]): number[] {
  const [fine, ...rest] = [...tracks].sort((a, b) => frameGap(a) - frameGap(b));
  if (!fine) return [];
  const own = fine.times.map((x) => toReal(fine, x));
  const [from, to] = [own[0], own[own.length - 1]];
  const extra = rest.flatMap((tr) => tr.times.map((x) => toReal(tr, x)).filter((t) => t < from - EPS || t > to + EPS));
  return [...own, ...extra].sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > EPS);
}

/** Índice del último instante que no pasa de `t`. */
export const instantAt = (line: number[], t: number) => frameAt(line, t + EPS);
