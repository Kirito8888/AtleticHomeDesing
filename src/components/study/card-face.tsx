import type { CardView } from "@/lib/study/cards/card-view";
import { maskView } from "@/lib/study/cards/masks";
import { cn } from "@/lib/utils";

export const cardImageUrl = (id: string) => `/api/study/card-images/${id}`;

/** Imagen con zonas tapadas. Al responder, la zona preguntada queda a la vista y solo se marca su borde. */
export function OcclusionImage({ o, revealed, className }: { o: NonNullable<CardView["occlusion"]>; revealed: boolean; className?: string }) {
  return (
    <span className={cn("relative mx-auto block max-w-full", className)} style={{ aspectRatio: `${o.width} / ${o.height}`, width: `min(100%, calc(60vh * ${o.width / o.height}))` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada servida por la API, sin optimizador */}
      <img src={cardImageUrl(o.imageId)} alt={revealed ? "Imagen con la zona preguntada a la vista" : "Imagen con la zona que se pregunta tapada"} className="absolute inset-0 size-full rounded-md" />
      {maskView(o.masks, o.ord, o.hideAll, revealed).map((m, i) => (
        <span
          key={i}
          aria-hidden
          data-mask={m.active ? "active" : "other"}
          className={cn("absolute rounded-sm border-2", m.active ? "border-primary" : "border-border bg-muted", m.active && !revealed && "grid place-items-center overflow-hidden bg-primary text-sm font-semibold text-primary-foreground")}
          style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}
        >
          {m.active && !revealed ? "?" : null}
        </span>
      ))}
    </span>
  );
}

/** Una cara de la tarjeta: texto, imagen suelta o imagen con zonas tapadas. Siempre texto plano, nunca HTML importado. */
export function CardFace({ card, side }: { card: Omit<CardView, "deckId">; side: "front" | "back" }) {
  const text = side === "front" ? card.front : card.back;
  const image = side === "front" ? card.frontImage : card.backImage;
  return (
    <span className="grid w-full min-w-0 gap-3">
      {card.occlusion ? <OcclusionImage o={card.occlusion} revealed={side === "back"} /> : null}
      {text ? <span className="block break-words whitespace-pre-wrap">{text}</span> : null}
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen privada servida por la API, sin optimizador
        <img src={cardImageUrl(image)} alt={side === "front" ? "Imagen de la pregunta" : "Imagen de la respuesta"} className="mx-auto max-h-[60vh] max-w-full rounded-md" />
      ) : null}
    </span>
  );
}
