import type { Mask } from "@/lib/study/cards/masks";

/** Progreso de una tarjeta, en los términos de `FlashcardReview`. */
export interface CardProgress {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  dueAt: Date;
  lastReviewedAt: Date;
  stability: number | null;
  difficulty: number | null;
}

export type AnkiItem =
  | { kind: "BASIC"; front: string; back: string; frontImage: string | null; backImage: string | null; progress: CardProgress | null }
  | { kind: "CLOZE"; text: string; extra: string; image: string | null; cards: Array<{ ord: number; progress: CardProgress | null }> }
  | { kind: "IMAGE"; title: string; extra: string; image: string; masks: Mask[]; hideAll: boolean; cards: Array<{ ord: number; progress: CardProgress | null }> };

export interface AnkiDeck {
  name: string;
  items: AnkiItem[];
}

/** Lo que no se puede traer, contado por motivo. */
export type SkipReason = "empty" | "noAnswer" | "badMask";

export interface ParsedApkg {
  decks: AnkiDeck[];
  skipped: Record<SkipReason, number>;
  /** Bytes de una imagen del mazo; `null` si no viene, pesa demasiado o no se puede abrir. */
  image: (name: string) => Uint8Array | null;
}

export interface ImportSummary {
  decks: Array<{ name: string; isNew: boolean; create: number; duplicates: number }>;
  create: number;
  duplicates: number;
  withProgress: number;
  images: number;
  /** Imágenes que no vienen en el fichero o no se pueden abrir. */
  imagesMissing: number;
  skipped: ParsedApkg["skipped"];
}

export class AnkiError extends Error {}
