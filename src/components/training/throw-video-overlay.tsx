"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const RESET = { alpha: 50, x: 0, y: 0, zoom: 100 };

/**
 * v3.27 · B pintado encima de A. El lienzo copia lo que enseña cada vídeo (que sigue alineado por el reloj común) y B se
 * puede mover, agrandar y hacer más o menos transparente. Nada de esto se guarda.
 */
export function OverlayCanvas({ a, b }: { a: RefObject<HTMLVideoElement | null>; b: RefObject<HTMLVideoElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [adjust, setAdjust] = useState(RESET);
  const live = useRef(adjust);
  useEffect(() => {
    live.current = adjust;
  });

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      const va = a.current;
      const vb = b.current;
      if (!c || !va?.videoWidth || !vb?.videoWidth) return;
      if (c.width !== va.videoWidth || c.height !== va.videoHeight) {
        c.width = va.videoWidth;
        c.height = va.videoHeight;
      }
      const g = c.getContext("2d");
      if (!g) return;
      const { alpha, x, y, zoom } = live.current;
      g.globalAlpha = 1;
      g.fillStyle = "#000";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(va, 0, 0, c.width, c.height);
      // B entero dentro del cuadro de A, y desde ahí se mueve y se agranda
      const fit = Math.min(c.width / vb.videoWidth, c.height / vb.videoHeight) * (zoom / 100);
      const w = vb.videoWidth * fit;
      const h = vb.videoHeight * fit;
      g.globalAlpha = alpha / 100;
      g.drawImage(vb, (c.width - w) / 2 + (x / 100) * c.width, (c.height - h) / 2 + (y / 100) * c.height, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [a, b]);

  const slider = (key: keyof typeof RESET, label: string, min: number, max: number) => (
    <label className="grid gap-1 text-xs">
      <span>
        {label}: {adjust[key]} %
      </span>
      <input type="range" min={min} max={max} step={1} value={adjust[key]} aria-label={label} className="h-11 w-full" onChange={(e) => setAdjust({ ...adjust, [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <div className="grid gap-2" data-testid="overlay">
      <canvas ref={canvas} role="img" aria-label="Los dos vídeos superpuestos" className="max-h-[60vh] w-full rounded-md bg-black object-contain" />
      {slider("alpha", "Opacidad de B", 0, 100)}
      <details className="rounded-md border p-3">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">Colocar B encima de A</summary>
        <div className="grid gap-2">
          {slider("x", "B hacia la derecha", -100, 100)}
          {slider("y", "B hacia abajo", -100, 100)}
          {slider("zoom", "Tamaño de B", 50, 200)}
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAdjust(RESET)}>
            Restablecer
          </Button>
        </div>
      </details>
    </div>
  );
}
