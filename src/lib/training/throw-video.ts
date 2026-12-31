/** v3.16 V1 · Vídeo de un intento técnico: topes y textos. Puro y sin `zod` (lo importan componentes de cliente). */
import type { Measure } from "@/lib/training/throw-video-measure";

export const CLIP_MAX_BYTES = 60 * 1024 * 1024;
export const VIDEO_QUOTA_BYTES = 1024 * 1024 * 1024;

export const mb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;

export type VideoUsage = { usedBytes: number; trashBytes: number; limitBytes: number };
/** `available: false` = el fichero no está en disco (p. ej. tras restaurar una copia, que no lleva vídeos). */
export type ThrowVideoView = { id: string; attemptId: string | null; bytes: number; durationMs: number; available: boolean; releaseS: number | null; captureFps: number | null; measure: Measure | null; shares: VideoShareView[]; comments: VideoCommentView[] };
/** v3.28 · Con quién está compartido un vídeo (solo entrenadoras con vínculo 1:1). */
export type VideoShareView = { coachId: string; name: string; since: string };
/** v3.28 · Comentario de la entrenadora. `atMs` = momento del vídeo; null = al vídeo entero. */
export type VideoCommentView = { id: string; body: string; atMs: number | null; createdAt: string; author: string; mine: boolean };
/** Lo que necesita la pantalla para compartir: a quién se puede y el texto que se consiente. */
export type ShareOptions = { coaches: Array<{ id: string; name: string }>; text: string; version: string };
export const COMMENT_MAX = 1000;
/** La pone el visor de Atlenza: sin ella, la dirección del vídeo compartido no da nada (abrirla en otra pestaña no lo descarga). */
export const PLAYER_HEADER = "x-atlenza-player";

export const CLIP_TOO_BIG = "El trozo ocupa más de 60 MB: acorta el inicio o el fin";
export const VIDEO_MISSING = "Vídeo no disponible: los vídeos no entran en las copias de seguridad";
