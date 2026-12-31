import { type Mask } from "./masks";

/** Lo que necesita la pantalla para enseñar una tarjeta (repaso y examen simulado). */
export interface CardView {
  id: string;
  deckId: string;
  front: string;
  back: string;
  frontImage: string | null;
  backImage: string | null;
  /** Imagen con zonas tapadas: `ord` es la zona que se pregunta. */
  occlusion: { imageId: string; width: number; height: number; masks: Mask[]; ord: number; hideAll: boolean } | null;
}

export const CARD_VIEW_SELECT = {
  id: true, deckId: true, front: true, back: true, ord: true, frontImageId: true, backImageId: true,
  note: { select: { kind: true, masks: true, hideAll: true, image: { select: { id: true, width: true, height: true } } } },
} as const;

interface Row {
  id: string;
  deckId: string;
  front: string;
  back: string;
  ord: number | null;
  frontImageId: string | null;
  backImageId: string | null;
  note: { kind: string; masks: unknown; hideAll: boolean; image: { id: string; width: number; height: number } | null } | null;
}

export function cardView(c: Row): CardView {
  const n = c.note;
  return {
    id: c.id, deckId: c.deckId, front: c.front, back: c.back, frontImage: c.frontImageId, backImage: c.backImageId,
    occlusion: n?.kind === "IMAGE" && n.image && c.ord ? { imageId: n.image.id, width: n.image.width, height: n.image.height, masks: (n.masks ?? []) as Mask[], ord: c.ord, hideAll: n.hideAll } : null,
  };
}
