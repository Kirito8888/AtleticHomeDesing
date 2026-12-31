// v3.24 · Zonas tapadas de una imagen, en fracciones (0–1) para que valgan a cualquier tamaño. Puro, sin zod (lo usa el navegador).
export interface Mask {
  /** Tarjeta a la que pertenece: dos zonas con el mismo número se preguntan juntas. */
  ord: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export const MASK_LIMITS = { max: 40, label: 200, minSide: 0.01 } as const;

const r4 = (n: number) => Math.round(n * 10_000) / 10_000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Rectángulo entre dos puntos, sin salirse de la imagen. `null` si es tan pequeño que parece un toque. */
export function maskBetween(a: { x: number; y: number }, b: { x: number; y: number }): Pick<Mask, "x" | "y" | "w" | "h"> | null {
  const [x0, x1] = [a.x, b.x].map((n) => clamp(n, 0, 1)).sort((p, q) => p - q);
  const [y0, y1] = [a.y, b.y].map((n) => clamp(n, 0, 1)).sort((p, q) => p - q);
  if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return null;
  return { x: r4(x0), y: r4(y0), w: r4(x1 - x0), h: r4(y1 - y0) };
}

/** Mueve o cambia de tamaño sin salirse de la imagen. */
export function nudgeMask(m: Mask, d: { dx?: number; dy?: number; dw?: number; dh?: number }): Mask {
  const w = clamp(m.w + (d.dw ?? 0), 0.03, 1);
  const h = clamp(m.h + (d.dh ?? 0), 0.03, 1);
  return { ...m, w: r4(w), h: r4(h), x: r4(clamp(m.x + (d.dx ?? 0), 0, 1 - w)), y: r4(clamp(m.y + (d.dy ?? 0), 0, 1 - h)) };
}

export const maskOrds = (masks: Mask[]) => [...new Set(masks.map((m) => m.ord))].sort((a, b) => a - b);

/** Qué se tapa al preguntar y al responder. Al responder, la zona preguntada queda a la vista. */
export function maskView(masks: Mask[], ord: number, hideAll: boolean, revealed: boolean): Array<Mask & { active: boolean }> {
  return masks.filter((m) => (m.ord === ord ? true : hideAll && !revealed)).map((m) => ({ ...m, active: m.ord === ord }));
}

/** Texto de cada tarjeta: el título como pregunta y las etiquetas de la zona como respuesta. */
export function maskCards(title: string, masks: Mask[], extra?: string | null): Array<{ ord: number; front: string; back: string }> {
  const t = title.trim();
  return maskOrds(masks).map((ord) => {
    const labels = [...new Set(masks.filter((m) => m.ord === ord && m.label?.trim()).map((m) => m.label!.trim()))].join(" · ");
    return { ord, front: t || "¿Qué hay en la zona tapada?", back: [labels || "Mira la zona marcada en la imagen.", extra?.trim()].filter(Boolean).join("\n\n") };
  });
}
