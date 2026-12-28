/** v3.16 V1 · Vídeo de un intento técnico: topes y textos. Puro y sin `zod` (lo importan componentes de cliente). */
import type { Measure } from "@/lib/training/throw-video-measure";

export const CLIP_MAX_BYTES = 60 * 1024 * 1024;
export const VIDEO_QUOTA_BYTES = 1024 * 1024 * 1024;

export const mb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;

export type VideoUsage = { usedBytes: number; trashBytes: number; limitBytes: number };
/** `available: false` = el fichero no está en disco (p. ej. tras restaurar una copia, que no lleva vídeos). */
export type ThrowVideoView = { id: string; attemptId: string | null; bytes: number; durationMs: number; available: boolean; releaseS: number | null; captureFps: number | null; measure: Measure | null };

export const CLIP_TOO_BIG = "El trozo ocupa más de 60 MB: acorta el inicio o el fin";
export const VIDEO_MISSING = "Vídeo no disponible: los vídeos no entran en las copias de seguridad";
