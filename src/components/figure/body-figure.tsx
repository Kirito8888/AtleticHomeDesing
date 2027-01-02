"use client";

import { Maximize2, Minus, Play, Plus, Square } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { FigureView } from "@/lib/figure/engine";
import type { FigureMarker } from "@/lib/figure/joints";
import { bothSides, FIGURE_GROUPS, structureLabel } from "@/lib/figure/names";
import { type FigurePaint, STRUCTURE_IDS } from "@/lib/figure/palette";
import type { FigureBody, MotionId } from "@/lib/figure/rig-types";
import { sendOrQueue } from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";

import type { FigureHandle, FigureStatus } from "./figure-canvas";

type Canvas = typeof import("./figure-canvas").FigureCanvas;

const VIEWS: Array<[FigureView, string]> = [
  ["front", "Delante"],
  ["back", "Detrás"],
  ["side", "De lado"],
];
const BODIES: Array<[FigureBody, string]> = [
  ["male", "Hombre"],
  ["female", "Mujer"],
];
const NO_PAINT: FigurePaint = [];

export type BodyFigureProps = {
  /** Cuerpo elegido (`prefs.figureBody`). */
  body: FigureBody;
  paint?: FigurePaint;
  /** Marcadores de articulación. Con lista, tocar marca (articulaciones incluidas) y no resalta la estructura. */
  markers?: readonly FigureMarker[];
  /** Qué hacer con ella, cuando aún no se ha tocado nada. */
  hint?: string;
  /** Qué se ve, en una frase: lo lee el lector de pantalla y da nombre a la figura. */
  label: string;
  /** Silueta 2D: mientras carga, sin WebGL, con error o si otra figura de la página tiene el 3D. */
  fallback: ReactNode;
  /** Al tocar una estructura (id con lado). Sin esto, solo se dice su nombre. */
  onPick?: (id: string) => void;
  /** Texto propio para lo tocado (p. ej. con sus series); por defecto, el nombre de la estructura. */
  describe?: (id: string) => string;
  /** Movimiento de este ejercicio: añade el botón de reproducir. Nunca empieza solo. */
  motion?: MotionId;
  className?: string;
};

/**
 * v3.29 · Figura 3D con sus controles. Modelo ligero en la página y completo al ampliar. El motor (three) se baja aparte
 * y solo si la figura llega a pintarse; hasta entonces, y si algo falla, manda `fallback`.
 */
export function BodyFigure(props: BodyFigureProps) {
  const [body, setBody] = useState(props.body);
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false); // aquí, para que siga al ampliar

  function choose(b: FigureBody) {
    setBody(b);
    sendOrQueue("/api/settings/prefs", { figureBody: b }, "Figura", "PATCH").catch((e: Error) => toast.error(e.message));
  }

  return (
    <div className={props.className}>
      <Stage {...props} body={body} moving={moving} onMove={setMoving} onBody={choose} paused={open} onExpand={() => setOpen(true)} />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="h-[92dvh] gap-2 sm:h-auto sm:w-[36rem]">
          <SheetHeader>
            <SheetTitle>Figura ampliada</SheetTitle>
            <SheetDescription className="sr-only">{props.label}</SheetDescription>
          </SheetHeader>
          <Stage {...props} body={body} moving={moving} onMove={setMoving} onBody={choose} large />
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Stage({
  body,
  paint = NO_PAINT,
  markers,
  hint = "Gira con el dedo y toca un músculo para ver su nombre.",
  label,
  fallback,
  onPick,
  describe = structureLabel,
  onBody,
  onExpand,
  motion,
  moving,
  onMove,
  paused = false,
  large = false,
}: BodyFigureProps & { moving: boolean; onMove: (on: boolean) => void; onBody: (b: FigureBody) => void; onExpand?: () => void; paused?: boolean; large?: boolean }) {
  const [status, setStatus] = useState<FigureStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const handle = useRef<FigureHandle>(null);
  const selectId = useId();
  const ready = status === "ready";
  const [Canvas, setCanvas] = useState<Canvas | null>(null);
  // A mano y no con next/dynamic: sin red y sin el fichero guardado, el fallo no puede llevarse por delante el registro
  useEffect(() => {
    let on = true;
    import("./figure-canvas").then(
      (m) => on && setCanvas(() => m.FigureCanvas),
      () => on && setStatus("failed"),
    );
    return () => {
      on = false;
    };
  }, [attempt]);
  // No se baja ni se dibuja hasta que está cerca de verse
  const wrap = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(large);
  useEffect(() => {
    if (near) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    io.observe(wrap.current!);
    return () => io.disconnect();
  }, [near]);
  const live = !paused && status !== "failed" && status !== "taken";

  function pick(id: string | null) {
    setPicked(id && !markers ? [id] : []);
    setSaid(id ? describe(id) : "");
    if (id) onPick?.(id);
  }
  function pickGroup(key: string) {
    const g = FIGURE_GROUPS.find((x) => x.key === key);
    setPicked(g ? bothSides(Object.keys(g.members), STRUCTURE_IDS) : []);
    setSaid(g ? `${g.label}: ${Object.values(g.members).join(", ")}` : "");
  }

  return (
    <div ref={wrap} className={cn("grid gap-2", large && "min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto]")} data-testid="body-figure" data-status={paused ? "paused" : status}>
      <div className={cn("relative grid place-items-center overflow-hidden", large ? "min-h-[18rem]" : live ? "h-[26rem]" : null)}>
        {ready && live ? null : <div className="grid size-full place-items-center overflow-hidden">{fallback}</div>}
        {live && near && Canvas ? (
          <Canvas
            key={attempt}
            ref={handle}
            body={body}
            model={large ? "full" : "lite"}
            paint={paint}
            markers={markers}
            selected={picked}
            motion={moving ? motion : null}
            onMotionFail={() => {
              onMove(false);
              toast.error("No se ha podido cargar el movimiento.");
            }}
            label={label}
            free={large}
            onPick={pick}
            onStatus={setStatus}
            className={cn("absolute inset-0", !ready && "pointer-events-none")}
          />
        ) : null}
        {ready && large ? (
          <div className="absolute right-1 bottom-1 grid gap-1">
            <Button type="button" variant="outline" size="icon" className="size-11" aria-label="Acercar" onClick={() => handle.current?.zoom(1.25)}>
              <Plus aria-hidden />
            </Button>
            <Button type="button" variant="outline" size="icon" className="size-11" aria-label="Alejar" onClick={() => handle.current?.zoom(0.8)}>
              <Minus aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>
      {ready && live ? (
        <div className="grid gap-2">
          <p aria-live="polite" data-testid="figure-name" className="min-h-10 text-center text-sm">
            {said ? <span className="font-medium">{said}</span> : <span className="text-muted-foreground">{hint}</span>}
          </p>
          {motion ? (
            <Button type="button" variant={moving ? "outline" : "default"} className="h-11 justify-self-center" onClick={() => onMove(!moving)}>
              {moving ? <Square aria-hidden /> : <Play aria-hidden />} {moving ? "Parar el movimiento" : "Ver el movimiento"}
            </Button>
          ) : null}
          <div className="flex flex-wrap justify-center gap-1.5">
            {VIEWS.map(([v, text]) => (
              <Button key={v} type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => handle.current?.view(v)}>
                {text}
              </Button>
            ))}
            {onExpand ? (
              <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={onExpand}>
                <Maximize2 aria-hidden /> Ampliar
              </Button>
            ) : null}
          </div>
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center justify-center text-muted-foreground">Más opciones de la figura</summary>
            <div className="grid gap-3 pt-1 pb-2">
              <div role="group" aria-label="Cuerpo de la figura" className="flex justify-center gap-1.5">
                {BODIES.map(([b, text]) => (
                  <Button key={b} type="button" size="sm" variant={b === body ? "secondary" : "outline"} aria-pressed={b === body} className="max-md:h-11" onClick={() => b !== body && onBody(b)}>
                    {text}
                  </Button>
                ))}
              </div>
              <div className="grid gap-1">
                <label htmlFor={selectId} className="text-xs text-muted-foreground">
                  Señalar un grupo en la figura
                </label>
                <select id={selectId} className="h-9 w-full rounded-md border bg-background px-2 max-md:h-11" defaultValue="" onChange={(e) => pickGroup(e.target.value)}>
                  <option value="">Ninguno</option>
                  {FIGURE_GROUPS.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </details>
        </div>
      ) : (
        <FigureNote
          status={paused ? "taken" : status}
          onRetry={() => {
            setStatus("loading");
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function FigureNote({ status, onRetry }: { status: FigureStatus; onRetry: () => void }) {
  if (status === "loading") return <p className="min-h-10 text-center text-sm text-muted-foreground">Cargando la figura 3D…</p>;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
      {status === "failed" ? <p>No se ha podido abrir la figura 3D.</p> : null}
      <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={onRetry}>
        {status === "failed" ? "Reintentar" : "Ver en 3D"}
      </Button>
    </div>
  );
}
