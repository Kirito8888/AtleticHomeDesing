"use client";

import { useEffect, useMemo, useState } from "react";

import { BodyMap, PainLegend } from "@/components/form/body-map";
import { Button } from "@/components/ui/button";
import { areaAt, type BodySide, describePain, type PainItem, painPaint } from "@/lib/figure/pain-map";
import type { FigureBody, Rgb } from "@/lib/figure/rig-types";
import { type BodyAreaName, injuryName } from "@/lib/recovery/injury-rules";

import { BodyFigure } from "./body-figure";

type Mode = "3d" | "flat";
const MODES: Array<[Mode, string]> = [
  ["3d", "Figura 3D"],
  ["flat", "Silueta"],
];
const START: Rgb[] = [[236, 190, 70], [230, 130, 50], [214, 66, 46], [150, 30, 44]];

/** Los colores de la escala de dolor del tema en uso (`--load-1`…), que la figura necesita en RGB. */
function usePainScale(): Rgb[] {
  const [scale, setScale] = useState(START);
  useEffect(() => {
    const read = () => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      const css = getComputedStyle(document.documentElement);
      setScale(
        [1, 2, 3, 4].map((n) => {
          ctx.fillStyle = css.getPropertyValue(`--load-${n}`).trim();
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)] as Rgb;
        }),
      );
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return scale;
}

/**
 * v3.29 · Molestias sobre la figura, con su lado y la escala de dolor; tocar elige zona y lado. La silueta plana se
 * conserva: se maneja con teclado y lector de pantalla y es lo que queda sin WebGL o sin red.
 */
export function PainFigure({ body, items, onPick, label, start = "3d" }: { body: FigureBody; items: PainItem[]; onPick: (area: BodyAreaName, side: BodySide) => void; label: string; start?: Mode }) {
  const [mode, setMode] = useState(start);
  const scale = usePainScale();
  const key = JSON.stringify(items.map(({ area, side, pain }) => ({ area, side, pain })));
  const { paint, markers } = useMemo(() => painPaint(JSON.parse(key) as PainItem[], scale), [key, scale]);
  const worst: Partial<Record<BodyAreaName, number>> = {};
  for (const i of items) worst[i.area] = Math.max(worst[i.area] ?? 0, i.pain);
  const flat = <BodyMap label={label} marked={items.map((i) => i.area)} intensity={worst} legend={false} onPick={(a) => onPick(a, null)} />;
  const text = items.length ? items.map((i) => `${injuryName(i)}, dolor ${i.pain} de 10`).join("; ") : "Nada marcado";
  return (
    <div className="grid gap-2" data-testid="pain-figure">
      <div role="group" aria-label="Cómo marcar la zona" className="flex justify-center gap-1.5">
        {MODES.map(([m, t]) => (
          <Button key={m} type="button" size="sm" variant={m === mode ? "secondary" : "outline"} aria-pressed={m === mode} className="max-md:h-11" onClick={() => setMode(m)}>
            {t}
          </Button>
        ))}
      </div>
      {mode === "flat" ? (
        flat
      ) : (
        <BodyFigure
          body={body}
          paint={paint}
          markers={markers}
          label={`${label}. ${text}. Con teclado o lector de pantalla, usa la silueta.`}
          hint="Gira con el dedo y toca un músculo o una articulación."
          describe={describePain}
          onPick={(id) => {
            const at = areaAt(id);
            if (at) onPick(at.area, at.side);
          }}
          fallback={flat}
        />
      )}
      <PainLegend />
    </div>
  );
}
