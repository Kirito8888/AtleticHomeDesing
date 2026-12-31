"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MASK_LIMITS, type Mask, maskBetween, nudgeMask } from "@/lib/study/cards/masks";
import { cn } from "@/lib/utils";

const STEP = 0.02;
const MOVES = [
  { label: "←: mover a la izquierda", text: "←", d: { dx: -STEP } },
  { label: "→: mover a la derecha", text: "→", d: { dx: STEP } },
  { label: "↑: subir", text: "↑", d: { dy: -STEP } },
  { label: "↓: bajar", text: "↓", d: { dy: STEP } },
  { label: "Ancho +: más ancha", text: "Ancho +", d: { dw: STEP } },
  { label: "Ancho −: más estrecha", text: "Ancho −", d: { dw: -STEP } },
  { label: "Alto +: más alta", text: "Alto +", d: { dh: STEP } },
  { label: "Alto −: más baja", text: "Alto −", d: { dh: -STEP } },
];

/** Tapa zonas de una imagen arrastrando el dedo. Sin arrastrar también se puede: «Añadir zona» y los botones de mover. */
export function MaskEditor({ src, ratio, masks, onChange }: { src: string; ratio: number; masks: Mask[]; onChange: (m: Mask[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Pick<Mask, "x" | "y" | "w" | "h"> | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const full = masks.length >= MASK_LIMITS.max;

  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const add = (m: Pick<Mask, "x" | "y" | "w" | "h">) => {
    if (full) return;
    onChange([...masks, { ...m, ord: Math.max(0, ...masks.map((x) => x.ord)) + 1 }]);
    setSel(masks.length);
  };
  const edit = (i: number, m: Mask) => onChange(masks.map((x, j) => (j === i ? m : x)));
  const rect = (m: Pick<Mask, "x" | "y" | "w" | "h">) => ({ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` });

  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">Arrastra el dedo sobre lo que quieras tapar. Cada zona es una tarjeta.</p>
      <div
        ref={box}
        data-testid="mask-canvas"
        className="relative mx-auto touch-none overflow-hidden rounded-md border select-none"
        style={{ aspectRatio: ratio, width: `min(100%, calc(60vh * ${ratio}))` }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = at(e);
        }}
        onPointerMove={(e) => from.current && setDraft(maskBetween(from.current, at(e)))}
        onPointerUp={(e) => {
          if (!from.current) return;
          const p = at(e);
          const m = maskBetween(from.current, p);
          from.current = null;
          setDraft(null);
          if (m) return add(m);
          // Un toque elige la zona de debajo (la última pintada, si hay varias)
          const hit = masks.findLastIndex((x) => p.x >= x.x && p.x <= x.x + x.w && p.y >= x.y && p.y <= x.y + x.h);
          setSel(hit < 0 ? null : hit);
        }}
        onPointerCancel={() => {
          from.current = null;
          setDraft(null);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local o imagen privada */}
        <img src={src} alt="Imagen para tapar zonas" draggable={false} className="pointer-events-none absolute inset-0 size-full" />
        {masks.map((m, i) => (
          <span key={i} aria-hidden className={cn("pointer-events-none absolute grid place-items-center overflow-hidden rounded-sm border-2 text-xs font-semibold", i === sel ? "border-primary bg-primary text-primary-foreground" : "border-foreground bg-muted text-foreground")} style={rect(m)}>
            {m.ord}
          </span>
        ))}
        {draft ? <span aria-hidden className="pointer-events-none absolute rounded-sm border-2 border-dashed border-primary bg-primary/30" style={rect(draft)} /> : null}
      </div>
      <Button type="button" variant="outline" className="min-h-11" disabled={full} onClick={() => add({ x: 0.35, y: 0.4, w: 0.3, h: 0.12 })}>
        Añadir zona en el centro
      </Button>
      {masks.length ? (
        <ul className="grid gap-2" aria-label="Zonas tapadas">
          {masks.map((m, i) => (
            <li key={i} className="grid gap-2 rounded-md border p-2">
              <div className="flex items-center gap-2">
                <Button type="button" variant={i === sel ? "default" : "outline"} className="size-11 shrink-0" aria-pressed={i === sel} aria-label={`Zona ${m.ord}: ajustar`} onClick={() => setSel(i === sel ? null : i)}>
                  {m.ord}
                </Button>
                <Input className="h-11 min-w-0" maxLength={MASK_LIMITS.label} aria-label={`Respuesta de la zona ${m.ord}`} placeholder="Qué es (opcional)" value={m.label ?? ""} onChange={(e) => edit(i, { ...m, label: e.target.value || undefined })} />
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 shrink-0"
                  aria-label={`Quitar la zona ${m.ord}`}
                  onClick={() => {
                    onChange(masks.filter((_, j) => j !== i));
                    setSel(null);
                  }}
                >
                  Quitar
                </Button>
              </div>
              {i === sel ? (
                <div className="grid grid-cols-4 gap-2" role="group" aria-label={`Ajustar la zona ${m.ord}`}>
                  {MOVES.map((v) => (
                    <Button key={v.label} type="button" variant="outline" className="min-h-11 px-1 text-xs" aria-label={v.label} onClick={() => edit(i, nudgeMask(m, v.d))}>
                      {v.text}
                    </Button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
