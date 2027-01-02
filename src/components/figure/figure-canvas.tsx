"use client";

import { type PointerEvent as ReactPointerEvent, type Ref, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";

import type { FigureEngine, FigureView } from "@/lib/figure/engine";
import type { FigureMarker } from "@/lib/figure/joints";
import type { FigurePaint } from "@/lib/figure/palette";
import type { FigureBody, FigureModel, MotionId } from "@/lib/figure/rig-types";
import { claimStage, releaseStage, type StageHost } from "@/lib/figure/stage";
import { cn } from "@/lib/utils";

export type FigureHandle = { view: (v: FigureView) => void; zoom: (factor: number) => void };
export type FigureStatus = "loading" | "ready" | "failed" | "taken";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Menos de esto es un toque, no un giro. */
const TAP_PX = 8;
const NONE: readonly FigureMarker[] = [];

/**
 * El lienzo de la figura. En la página, arrastrar en horizontal gira y en vertical sigue moviendo la página; con
 * `free` (ampliada) también inclina, dos dedos acercan y, acercada, se sube y se baja por el cuerpo.
 */
export function FigureCanvas({
  ref,
  body,
  model,
  paint,
  markers,
  selected,
  motion = null,
  onMotionFail,
  label,
  free = false,
  onPick,
  onStatus,
  className,
}: {
  ref?: Ref<FigureHandle>;
  body: FigureBody;
  model: FigureModel;
  paint: FigurePaint;
  /** Con lista (aunque esté vacía) también se tocan las articulaciones: `joint_knee_l`. */
  markers?: readonly FigureMarker[];
  selected: readonly string[];
  /** Movimiento que se está reproduciendo. */
  motion?: MotionId | null;
  onMotionFail?: () => void;
  label: string;
  free?: boolean;
  onPick: (id: string | null) => void;
  onStatus: (s: FigureStatus) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<FigureEngine | null>(null);
  const [shown, setShown] = useState(false);
  const status = useEffectEvent((s: FigureStatus) => onStatus(s));
  const motionFailed = useEffectEvent(() => onMotionFail?.());
  const dress = useEffectEvent((e: FigureEngine) => {
    e.setPaint(paint);
    e.setMarkers(markers ?? NONE);
    e.setSelected(selected);
    e.onMotionFail = () => motionFailed();
    e.setMotion(motion);
  });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);

  useImperativeHandle(ref, () => ({ view: (v) => engine.current?.view(v, !calm()), zoom: (f) => engine.current?.zoom(f) }), []);

  // El motor es de quien lo tiene; cambiar de cuerpo o de modelo reutiliza el mismo contexto
  useEffect(() => {
    const el = host.current!;
    const abort = new AbortController();
    const size = new ResizeObserver(() => engine.current?.resize(el.clientWidth, el.clientHeight));
    const me: StageHost = {
      el,
      onTaken: () => {
        engine.current = null;
        status("taken");
      },
      onLost: () => {
        engine.current = null;
        status("failed");
      },
    };
    void (async () => {
      try {
        const e = await claimStage(me);
        if (!e || abort.signal.aborted) return;
        engine.current = e;
        dress(e);
        size.observe(el);
        e.resize(el.clientWidth, el.clientHeight);
        if (!(await e.load(body, model, abort.signal)) || abort.signal.aborted) return;
        setShown(true);
        status("ready");
      } catch {
        // Sin WebGL, sin red o con el fichero dañado: la silueta 2D
        if (abort.signal.aborted) return;
        releaseStage(me);
        engine.current = null;
        status("failed");
      }
    })();
    return () => {
      abort.abort();
      size.disconnect();
      engine.current = null;
      releaseStage(me);
    };
  }, [body, model]);

  useEffect(() => engine.current?.setPaint(paint), [paint]);
  useEffect(() => engine.current?.setMarkers(markers ?? NONE), [markers]);
  useEffect(() => engine.current?.setSelected(selected), [selected]);
  useEffect(() => engine.current?.setMotion(motion), [motion]);

  const at = (e: ReactPointerEvent) => {
    const r = host.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  function down(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    if (pointers.current.size === 0) moved.current = 0;
    else moved.current = TAP_PX; // dos dedos nunca es un toque
    pointers.current.set(e.pointerId, at(e));
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: ReactPointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    const eng = engine.current;
    if (!prev || !eng) return;
    const now = at(e);
    const dx = now.x - prev.x;
    const dy = now.y - prev.y;
    if (pointers.current.size === 2 && free) {
      const before = spread();
      pointers.current.set(e.pointerId, now);
      if (before > 0) eng.zoom(spread() / before);
      return;
    }
    pointers.current.set(e.pointerId, now);
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (moved.current < TAP_PX) return;
    eng.rotate((dx / Math.max(1, host.current!.clientWidth)) * Math.PI * 1.4, free && !eng.zoomed ? dy * 0.006 : 0);
    if (free && eng.zoomed) eng.pan(dy);
  }
  function up(e: ReactPointerEvent) {
    const had = pointers.current.delete(e.pointerId);
    if (!had || e.type !== "pointerup" || pointers.current.size || moved.current >= TAP_PX || !engine.current) return;
    const { x, y } = at(e);
    const joint = markers ? engine.current.pickJoint(x, y) : null;
    onPick(joint ? `joint_${joint}` : engine.current.pick(x, y));
  }

  return (
    <div
      ref={host}
      role="img"
      aria-label={label}
      data-testid="figure-canvas"
      data-model={model}
      data-body={body}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={free ? (e) => engine.current?.zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08) : undefined}
      className={cn("cursor-grab select-none active:cursor-grabbing", free ? "touch-none" : "touch-pan-y", !shown && "opacity-0", className)}
    />
  );
}
