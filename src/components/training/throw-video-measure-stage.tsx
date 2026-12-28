"use client";

import { type RefObject, useEffect, useRef } from "react";

import type { Measure, Pt, TimedPt } from "@/lib/training/throw-video-measure";

/** Al volver a arrastrar, la marca se mueve a un cuarto de la velocidad del dedo: sin eso, un dedo son 5 px del vídeo. */
const FINE = 0.25;
const TAP_PX = 6;
const LOUPE = 112;

const clamp = (v: number) => Math.max(0, Math.min(1, v));

export type StageMarks = Pick<Measure, "shapes" | "horizon" | "scale" | "points" | "javelin" | "fixed">;

/**
 * v3.18 V3 · Capa sobre el vídeo: enseña las marcas y coloca la que se está poniendo, con lupa. Tocar coloca; arrastrar
 * después afina. Con teclado o lector de pantalla se usan los botones de flecha del panel.
 */
export function MeasureStage({ video, w, h, marks, t, placed, cursor, active, painted, onCursor }: { video: RefObject<HTMLVideoElement | null>; w: number; h: number; marks: StageMarks; t: number; placed: Pt[]; cursor: Pt | null; active: boolean; painted: number; onCursor: (p: Pt) => void }) {
  const drag = useRef<{ x: number; y: number; from: Pt | null; moved: boolean } | null>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const region = Math.max(24, Math.min(w, h) / 14);

  useEffect(() => {
    const g = loupe.current?.getContext("2d");
    const v = video.current;
    if (!g || !v || !cursor) return;
    const size = g.canvas.width;
    g.imageSmoothingEnabled = false;
    g.fillStyle = "black";
    g.fillRect(0, 0, size, size);
    g.drawImage(v, cursor.x * w - region / 2, cursor.y * h - region / 2, region, region, 0, 0, size, size);
  }, [cursor, painted, video, w, h, region]);

  const at = (e: React.PointerEvent): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const same = (x: { t: number }) => Math.abs(x.t - t) < 1e-4;

  return (
    <div
      className={active ? "absolute inset-0 cursor-crosshair touch-none select-none" : "pointer-events-none absolute inset-0"}
      data-testid="measure-stage"
      onPointerDown={(e) => {
        if (!active) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, from: cursor, moved: false };
        if (!cursor) onCursor(at(e));
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) d.moved = true;
        if (!d.from) return onCursor(at(e));
        if (!d.moved) return;
        const r = e.currentTarget.getBoundingClientRect();
        onCursor({ x: clamp(d.from.x + ((e.clientX - d.x) * FINE) / r.width), y: clamp(d.from.y + ((e.clientY - d.y) * FINE) / r.height) });
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (d?.from && !d.moved) onCursor(at(e));
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="size-full" aria-hidden>
        {marks.horizon ? <Path pts={[marks.horizon.a, marks.horizon.b]} w={w} h={h} dash="8 5" /> : null}
        {marks.scale ? <Path pts={[marks.scale.a, marks.scale.b]} w={w} h={h} dash="2 5" ends /> : null}
        {marks.javelin && same(marks.javelin) ? <Path pts={[marks.javelin.a, marks.javelin.b]} w={w} h={h} ends /> : null}
        {marks.shapes.map((s, i) =>
          same(s) ? (
            <g key={i}>
              <Path pts={s.pts} w={w} h={h} ends />
              <text x={s.pts[s.kind === "angle" ? 1 : 0].x * w} y={s.pts[s.kind === "angle" ? 1 : 0].y * h - h / 40} fontSize={Math.max(w, h) / 24} className="fill-white stroke-black font-semibold" strokeWidth={Math.max(w, h) / 160} paintOrder="stroke">
                {i + 1}
              </text>
            </g>
          ) : null,
        )}
        {marks.points.map((p) => (
          <Dot key={p.t} p={p} w={w} h={h} size={same(p) ? 9 : 5} />
        ))}
        {[marks.fixed?.a, marks.fixed?.b].map((p, i) => (p && same(p) ? <Dot key={i} p={p} w={w} h={h} size={9} /> : null))}
        {placed.length ? <Path pts={placed} w={w} h={h} ends /> : null}
        {cursor ? <Cross p={cursor} w={w} h={h} /> : null}
      </svg>
      {cursor ? (
        <div className="pointer-events-none absolute top-1 overflow-hidden rounded-md border-2 border-white bg-black shadow" style={{ width: LOUPE, height: LOUPE, [cursor.x > 0.5 ? "left" : "right"]: 4 }} aria-hidden>
          <canvas ref={loupe} width={LOUPE * 2} height={LOUPE * 2} className="size-full" data-testid="measure-loupe" />
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white mix-blend-difference" />
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white mix-blend-difference" />
        </div>
      ) : null}
    </div>
  );
}

type Box = { w: number; h: number };
/** Trazo blanco con borde negro: se ve sobre cualquier imagen. El grosor va en píxeles de pantalla. */
function Stroke({ d, width, dash }: { d: string; width: number; dash?: string }) {
  const shared = { d, fill: "none", strokeLinecap: "round" as const, vectorEffect: "non-scaling-stroke" as const };
  return (
    <>
      <path {...shared} className="stroke-black" strokeWidth={width + 2} strokeOpacity={0.7} />
      <path {...shared} className="stroke-white" strokeWidth={width} strokeDasharray={dash} />
    </>
  );
}
function Path({ pts, w, h, dash, ends }: { pts: Pt[]; dash?: string; ends?: boolean } & Box) {
  return (
    <>
      {pts.length > 1 ? <Stroke d={`M${pts.map((p) => `${p.x * w} ${p.y * h}`).join("L")}`} width={2} dash={dash} /> : null}
      {ends || pts.length === 1 ? pts.map((p, i) => <Dot key={i} p={p} w={w} h={h} size={6} />) : null}
    </>
  );
}
const Dot = ({ p, w, h, size }: { p: Pt | TimedPt; size: number } & Box) => <Stroke d={`M${p.x * w} ${p.y * h}h0.001`} width={size} />;
/** Cruz con hueco: no tapa lo que se marca. */
function Cross({ p, w, h }: { p: Pt } & Box) {
  const [x, y] = [p.x * w, p.y * h];
  const [i, o] = [Math.max(w, h) / 90, Math.max(w, h) / 28];
  return <Stroke d={`M${x - o} ${y}H${x - i}M${x + i} ${y}H${x + o}M${x} ${y - o}V${y - i}M${x} ${y + i}V${y + o}`} width={1.5} />;
}
