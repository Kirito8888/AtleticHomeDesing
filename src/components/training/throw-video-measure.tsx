"use client";

import { type ReactNode, type RefObject, useMemo, useRef, useState } from "react";

import { Chips } from "@/components/form/chips";
import { FrameControls } from "@/components/training/frame-controls";
import { MeasureStage } from "@/components/training/throw-video-measure-stage";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatNum } from "@/lib/format";
import { cameraRange, emptyMeasure, hasValue, isMeasured, MAX_POINTS, MAX_SHAPES, type Measure, measureResults, MIN_POINTS, type Outcome, pointStep, type Pt, type TimedPt } from "@/lib/training/throw-video-measure";
import { frameGap, track } from "@/lib/training/throw-video-sync";
import { frameAt, type OpenClip } from "@/lib/training/video-cut";

export type VideoMarks = { releaseS: number | null; captureFps: number | null; measure: Measure | null };

type Tool = "line" | "angle" | "repeat-shape" | "horizon" | "scale" | "point" | "repeat-point" | "fixed" | "javelin";
const STEPS: Record<Tool, string[]> = {
  line: ["un extremo de la línea", "el otro extremo"],
  angle: ["el primer lado", "el vértice", "el segundo lado"],
  "repeat-shape": ["otra vez el primer punto de tu dibujo, sin mirar dónde lo pusiste"],
  horizon: ["un extremo de algo horizontal de verdad", "el otro extremo"],
  scale: ["un extremo de la longitud conocida", "el otro extremo"],
  point: ["siempre el mismo punto del implemento"],
  "repeat-point": ["otra vez el mismo punto del implemento, sin mirar dónde lo pusiste"],
  fixed: ["un punto del fondo que no se mueva (primer fotograma)", "el mismo punto del fondo (último fotograma)"],
  javelin: ["la cola de la jabalina", "la punta"],
};
const NONE = { shapes: [], horizon: null, scale: null, points: [], javelin: null, fixed: null };
const num = (s: string) => Number(s.trim().replace(",", ".") || NaN);
/** El margen se redondea hacia arriba. */
const tenth = (v: number) => formatNum(Math.round(v * 10) / 10 || 0, 1);
const text = (o: Outcome, unit: string) => (hasValue(o) ? `${tenth(o.value)}${unit === "°" ? unit : ""} ± ${tenth(Math.ceil(o.margin * 10 - 1e-9) / 10)}${unit}` : "");

/** La velocidad, en las dos unidades. */
const kmh = (o: Outcome): Outcome => (hasValue(o) ? { value: o.value * 3.6, margin: o.margin * 3.6 } : o);

/**
 * v3.18 V3 · Dibujar y medir la salida sobre el vídeo del visor (`children`). Se guarda solo tras cada marca; los resultados
 * no se guardan: se recalculan (`throw-video-measure.ts`). Sin «ángulo ideal», colores de aprobado ni consejos.
 */
export function ThrowVideoMeasure({ id, clip, video, size, frame, seek, painted, active, javelin, marks, onMarks, onDirty, children }: { id: string; clip: OpenClip; video: RefObject<HTMLVideoElement | null>; size: { w: number; h: number } | null; frame: number; seek: (n: number) => void; painted: number; active: boolean; javelin: boolean; marks: VideoMarks; onMarks: (m: Partial<VideoMarks>) => void; onDirty: (d: boolean) => void; children: ReactNode }) {
  const [stored, setStored] = useState(marks.measure);
  const [history, setHistory] = useState<Array<Measure | null>>([]);
  const [mode, setMode] = useState<"draw" | "release">("draw");
  const [tool, setTool] = useState<Tool | null>(null);
  const [placed, setPlaced] = useState<TimedPt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [coarse, setCoarse] = useState(1);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const [error, setError] = useState("");
  const [marking, setMarking] = useState(false);
  const [length, setLength] = useState(marks.measure?.scale ? String(marks.measure.scale.lengthM).replace(".", ",") : "");
  const queue = useRef<{ next?: { measure: Measure | null }; busy: boolean }>({ busy: false });

  const m = useMemo(() => stored ?? emptyMeasure(size?.w ?? 16, size?.h ?? 16), [stored, size]);
  const clock = useMemo(() => {
    if (marks.releaseS === null || !marks.captureFps) return null;
    const tr = track(clip, marks.releaseS, marks.captureFps);
    return { releaseS: marks.releaseS, scale: tr.scale, frameS: frameGap(tr) };
  }, [clip, marks.releaseS, marks.captureFps]);
  const r = useMemo(() => measureResults(m, clock, javelin), [m, clock, javelin]);

  const t = clip.times[frame];
  const frameOfTime = (s: number) => frameAt(clip.times, s + 1e-4);
  const releaseFrame = clock ? frameOfTime(clock.releaseS) : null;
  const step = clock ? pointStep(clock.frameS) : 1;

  // ---------- Guardado: uno detrás de otro, siempre lo último ----------
  async function flush() {
    const q = queue.current;
    if (q.busy) return;
    q.busy = true;
    while (q.next) {
      const body = q.next;
      q.next = undefined;
      setStatus("saving");
      try {
        await api(`/api/training/throw-videos/${id}`, { method: "PATCH", body });
        onMarks(body);
      } catch (e) {
        q.next ??= body;
        q.busy = false;
        setError((e as Error).message);
        return setStatus("error");
      }
    }
    q.busy = false;
    setStatus("saved");
    onDirty(false);
  }
  function put(next: Measure | null) {
    const value = next && (isMeasured(next) || next.repeat) ? next : null;
    setStored(value);
    queue.current.next = { measure: value };
    onDirty(true);
    void flush();
  }
  function commit(change: Partial<Measure>) {
    setHistory((h) => [...h.slice(-49), stored]);
    put({ ...m, ...change });
  }

  // ---------- Marcar ----------
  function start(next: Tool, at?: number) {
    setTool(next);
    setPlaced([]);
    setCursor(null);
    if (at !== undefined) seek(at);
  }
  const stop = () => {
    setTool(null);
    setPlaced([]);
    setCursor(null);
  };
  const range = cameraRange(m, clock);
  const usedPoints = m.points.filter((p) => clock && p.t > clock.releaseS + 5e-4);
  // En la suelta: así la cámara solo tiene que estar quieta durante la salida
  const startAtRelease = (next: "horizon" | "scale") => start(next, releaseFrame ?? undefined);
  const startPoints = () => start("point", (usedPoints.length ? frameOfTime(usedPoints[usedPoints.length - 1].t) : releaseFrame!) + step);

  function fix() {
    if (!cursor || !tool || video.current?.seeking) return;
    const all = [...placed, { t, ...cursor }];
    setCursor(null);
    if (all.length < STEPS[tool].length) {
      setPlaced(all);
      if (tool === "fixed") seek(frameOfTime(range![1]));
      return;
    }
    const [a, b] = all;
    const segment = b && { t: a.t, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
    const again = (of: "point" | "shape", s: { t: number } & Pt) => ({ repeat: { t: s.t, of, a: { x: s.x, y: s.y }, b: cursor } });
    switch (tool) {
      case "line":
      case "angle":
        commit({ shapes: [...m.shapes, { kind: tool, t: a.t, pts: all.map(({ x, y }) => ({ x, y })) }] });
        return stop();
      case "repeat-shape": {
        const s = m.shapes[m.shapes.length - 1];
        commit(again("shape", { t: s.t, ...s.pts[0] }));
        return stop();
      }
      case "horizon":
        commit({ horizon: segment });
        return stop();
      case "scale":
        commit({ scale: { ...segment, lengthM: num(length) } });
        return stop();
      case "javelin":
        commit({ javelin: segment });
        return stop();
      case "fixed":
        commit({ fixed: { a, b } });
        return stop();
      case "point": {
        commit({ points: [...m.points.filter((p) => p.t !== t), a].sort((p, q) => p.t - q.t) });
        if (m.repeat?.of !== "point") return start("repeat-point");
        return advance();
      }
      case "repeat-point":
        commit(again("point", m.points.find((p) => p.t === t)!));
        return advance();
    }
  }
  function advance() {
    if (frame >= clip.times.length - 1) return stop();
    start("point", frame + step);
  }
  function undo() {
    if (placed.length) {
      setPlaced(placed.slice(0, -1));
      setCursor(null);
      return seek(frameOfTime(placed[placed.length - 1].t));
    }
    if (!history.length) return;
    const prev = history[history.length - 1];
    const gone = m.points.find((p) => !prev?.points.some((x) => x.t === p.t));
    setHistory(history.slice(0, -1));
    put(prev);
    if (tool === "repeat-point" || tool === "repeat-shape") stop();
    setCursor(null);
    if (gone && tool) start("point", frameOfTime(gone.t));
  }
  async function clear() {
    if (!(await confirmDialog({ title: "¿Borrar todas las medidas de este vídeo?", description: "Se borran los dibujos y las marcas de la salida. El vídeo se queda.", confirmLabel: "Borrar medidas", destructive: true }))) return;
    stop();
    setHistory((h) => [...h.slice(-49), stored]);
    put(null);
  }
  const move = (dx: number, dy: number) => cursor && setCursor({ x: Math.max(0, Math.min(1, cursor.x + (dx * coarse) / m.w)), y: Math.max(0, Math.min(1, cursor.y + (dy * coarse) / m.h)) });

  const locked = placed.length > 0 || tool === "repeat-point" || tool === "repeat-shape" || tool === "fixed" || tool === "javelin";
  const tooEarly = tool === "point" && releaseFrame !== null && frame <= releaseFrame;
  // Al repetir una marca y con el punto fijo no se enseña nada: verlo influiría
  const blind = tool === "repeat-point" || tool === "repeat-shape" || tool === "fixed";

  const lengthM = num(length);
  const lengthOk = lengthM >= 0.05 && lengthM <= 100;
  const aspect = size ? size.w / size.h : null;

  return (
    <>
      <div className="relative mx-auto w-full" style={aspect ? { aspectRatio: String(aspect), maxWidth: `calc(${active ? 55 : 70}vh * ${aspect})` } : undefined}>
        {children}
        {active && size ? <MeasureStage video={video} w={m.w} h={m.h} marks={blind ? NONE : m} t={t} placed={blind ? [] : placed} cursor={cursor} active={tool !== null && !tooEarly} painted={painted} onCursor={setCursor} /> : null}
      </div>

      {active && size ? (
        <div className="grid gap-3" data-testid="measure-panel">
          {tool ? (
            <div className="grid gap-2" data-testid="measure-tool">
              <p role="status" className="text-sm">
                {tooEarly ? "Este fotograma no es posterior a la suelta: avanza." : `Marca ${STEPS[tool][placed.length]}.`}
              </p>
              {locked ? <p className="text-xs tabular-nums text-muted-foreground">Fotograma {frame + 1} de {clip.times.length}</p> : <FrameControls frame={frame} total={clip.times.length} seconds={t} onSeek={seek} />}
              {tool === "point" ? (
                <p className="text-xs text-muted-foreground" data-testid="point-count">
                  {usedPoints.length} {usedPoints.length === 1 ? "punto" : "puntos"} · {formatNum(Math.round(r.spanMs))} ms cubiertos{hasValue(r.release) ? ` · margen ± ${formatNum(Math.ceil(r.release.margin * 10) / 10, 1)}°` : ""}. Lo que baja el margen es el tiempo que cubren: tras cada punto avanzo {step === 1 ? "un fotograma" : `${step} fotogramas`}.
                </p>
              ) : null}
              {cursor ? (
                <div className="grid gap-2">
                  <div className="grid grid-cols-5 gap-2" role="group" aria-label="Ajuste fino de la marca">
                    {([["←", "la izquierda", -1, 0], ["↑", "arriba", 0, -1], ["↓", "abajo", 0, 1], ["→", "la derecha", 1, 0]] as const).map(([icon, name, dx, dy]) => (
                      <Button key={name} type="button" variant="outline" className="min-h-11 px-0" aria-label={`Mover la marca hacia ${name}`} onClick={() => move(dx, dy)}>
                        {icon}
                      </Button>
                    ))}
                    <Button type="button" variant="outline" className="min-h-11 px-0 tabular-nums" aria-label={`Paso de las flechas: ${coarse} px`} onClick={() => setCoarse(coarse === 1 ? 10 : 1)}>
                      {coarse} px
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Arrastra para afinar (va despacio) o toca en otro sitio para recolocarla.</p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-muted-foreground">Toca el vídeo para ponerla.</p>
                  <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={tooEarly} onClick={() => setCursor({ x: 0.5, y: 0.5 })}>
                    Ponerla en el centro
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="min-h-11 flex-1" disabled={!cursor || tooEarly} onClick={fix}>
                  Fijar
                </Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={!placed.length && !history.length} onClick={undo}>
                  Deshacer
                </Button>
                <Button type="button" variant="outline" className="min-h-11" onClick={stop}>
                  {tool === "point" ? "Terminar" : "Cancelar"}
                </Button>
              </div>
            </div>
          ) : marking ? (
            <ReleaseForm id={id} clip={clip} frame={frame} seek={seek} fps={marks.captureFps} onCancel={() => setMarking(false)} onSaved={(x) => {
              onMarks(x);
              setMarking(false);
            }} />
          ) : (
            <>
              <Chips label="Qué medir" options={[{ value: "draw", label: "Dibujar" }, { value: "release", label: "Salida" }]} value={mode} onChange={(v) => v && setMode(v)} />
              <FrameControls frame={frame} total={clip.times.length} seconds={t} onSeek={seek} />
              {mode === "draw" ? (
                <div className="grid gap-2">
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={m.shapes.length >= MAX_SHAPES} onClick={() => start("line")}>
                      Línea
                    </Button>
                    <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={m.shapes.length >= MAX_SHAPES} onClick={() => start("angle")}>
                      Ángulo
                    </Button>
                  </div>
                  {m.shapes.length ? (
                    <ul className="grid gap-1" data-testid="measure-shapes">
                      {m.shapes.map((s, i) => {
                        const name = `${s.kind === "line" ? "Línea" : "Ángulo"} ${i + 1}`;
                        return (
                          <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="min-w-0 flex-1 tabular-nums">
                              {name}: {hasValue(r.shapes[i]) ? <strong>{text(r.shapes[i], "°")}</strong> : <span className="text-muted-foreground">sin número; falta {(r.shapes[i] as { missing: string[] }).missing.join("; ")}</span>}
                            </span>
                            <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Ver ${name} en su fotograma`} onClick={() => seek(frameOfTime(s.t))}>
                              Ver
                            </Button>
                            <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Borrar ${name}`} onClick={() => commit({ shapes: m.shapes.filter((_, k) => k !== i) })}>
                              Borrar
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">Cada dibujo se queda en su fotograma.</p>
                  )}
                  {m.shapes.length && !m.repeat ? (
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => start("repeat-shape", frameOfTime(m.shapes[m.shapes.length - 1].t))}>
                      Repetir una marca (precisión)
                    </Button>
                  ) : null}
                  {m.shapes.some((s) => s.kind === "line") && !m.horizon ? (
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => start("horizon")}>
                      Marcar la horizontal
                    </Button>
                  ) : null}
                </div>
              ) : (
                <>
                  <ol className="grid gap-3 text-sm" data-testid="measure-steps">
                    <Step title="1. Suelta y fps" done={clock ? `fotograma ${releaseFrame! + 1}, grabado a ${formatNum(marks.captureFps!)} fps` : null}>
                      <StepButton onClick={() => {
                        if (releaseFrame !== null) seek(releaseFrame);
                        setMarking(true);
                      }}>{clock ? "Cambiar la suelta" : "Marcar la suelta"}</StepButton>
                    </Step>
                    <Step title="2. Horizontal" done={m.horizon ? "marcada" : null} hint="Algo horizontal de verdad y lejos de la cámara: una línea del campo vista de lado, una valla. Márcala en el fotograma de la suelta.">
                      <StepButton onClick={() => startAtRelease("horizon")}>{m.horizon ? "Repetir la horizontal" : "Marcar la horizontal"}</StepButton>
                      {m.horizon ? <StepButton onClick={() => commit({ horizon: null })}>Quitar la horizontal</StepButton> : null}
                    </Step>
                    <Step title="3. El implemento tras la suelta" done={usedPoints.length ? `${usedPoints.length} ${usedPoints.length === 1 ? "punto" : "puntos"} en ${formatNum(Math.round(r.spanMs))} ms${m.repeat?.of === "point" ? "" : ", sin repetir ninguno"}` : null} hint={clock ? `Mínimo ${MIN_POINTS} fotogramas, siempre el mismo punto${javelin ? " (por ejemplo, el encordado)" : ""}. El primero se marca dos veces para medir tu precisión.` : "Antes, marca la suelta."}>
                      <StepButton disabled={!clock || releaseFrame! >= clip.times.length - 1 || m.points.length >= MAX_POINTS} onClick={startPoints}>{usedPoints.length ? "Añadir puntos" : "Marcar puntos"}</StepButton>
                      {usedPoints.length && m.repeat?.of !== "point" ? <StepButton onClick={() => start("repeat-point", frameOfTime(usedPoints[0].t))}>Repetir el primer punto</StepButton> : null}
                      {m.points.some((p) => p.t === t) ? <StepButton onClick={() => commit({ points: m.points.filter((p) => p.t !== t) })}>Quitar el de este fotograma</StepButton> : null}
                      {r.ignored ? <StepButton onClick={() => commit({ points: usedPoints })}>{`Quitar ${r.ignored} que ${r.ignored === 1 ? "no es posterior" : "no son posteriores"} a la suelta`}</StepButton> : null}
                    </Step>
                    <Step title="4. Punto fijo del fondo" done={m.fixed ? (r.camera ? `se mueve ${formatNum(r.camera.moved, 1)} px (se admiten ${formatNum(r.camera.limit, 1)})` : "marcado") : null} hint="Comprueba que la cámara no se movió: la misma esquina nítida (un poste, una grada; no el brillo de un foco) en el primer y el último fotograma marcados.">
                      <StepButton disabled={usedPoints.length < MIN_POINTS || !range} onClick={() => start("fixed", frameOfTime(range![0]))}>{m.fixed ? "Repetir el punto fijo" : "Marcar el punto fijo"}</StepButton>
                    </Step>
                    <Step title="5. Escala (velocidad y menos margen)" done={m.scale ? `${formatNum(m.scale.lengthM, 2)} m` : null} hint={`Una longitud que hayas medido y que esté en el plano del lanzamiento, a la misma distancia de la cámara que el implemento${javelin ? "; vale la propia jabalina en la suelta, con su largo" : ""}. No son los metros del lanzamiento. Si no la tienes, déjalo.`}>
                      <label className="grid w-full gap-1 text-xs">
                        Longitud real (m)
                        <Input inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} onBlur={() => m.scale && lengthOk && lengthM !== m.scale.lengthM && commit({ scale: { ...m.scale, lengthM } })} />
                      </label>
                      <StepButton disabled={!lengthOk} onClick={() => startAtRelease("scale")}>{m.scale ? "Repetir la escala" : "Marcar la escala"}</StepButton>
                      {m.scale ? <StepButton onClick={() => commit({ scale: null })}>Quitar la escala</StepButton> : null}
                    </Step>
                    {javelin ? (
                      <Step title="6. Punta y cola en la suelta" done={m.javelin ? "marcadas" : null} hint={clock ? undefined : "Antes, marca la suelta."}>
                        <StepButton disabled={!clock} onClick={() => start("javelin", releaseFrame!)}>{m.javelin ? "Repetir punta y cola" : "Marcar cola y punta"}</StepButton>
                        {m.javelin ? <StepButton onClick={() => commit({ javelin: null })}>Quitar punta y cola</StepButton> : null}
                      </Step>
                    ) : null}
                  </ol>
                  <div className="grid gap-2 rounded-md border p-3" data-testid="measure-results">
                    <Result name="Ángulo de salida" o={r.release} unit="°" />
                    <Result name="Velocidad de salida" o={r.speed} unit=" m/s" like={r.release} also={text(kmh(r.speed), " km/h")} />
                    {javelin ? <Result name="Actitud de la jabalina" o={r.attitude} unit="°" like={r.release} /> : null}
                    {javelin ? <Result name="Ángulo de ataque" o={r.attack} unit="°" like={r.release} /> : null}
                    <Explain javelin={javelin} sigma={r.sigmaPx} used={r.used} spanMs={r.spanMs} fps={marks.captureFps} known={r.gravity === "known"} limit={r.camera?.limit ?? null} />
                  </div>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={!history.length} onClick={undo}>
                  Deshacer
                </Button>
                {stored ? (
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => void clear()}>
                    Borrar medidas
                  </Button>
                ) : null}
              </div>
            </>
          )}
          {status === "error" ? (
            <div role="alert" className="grid gap-2 rounded-md border border-destructive/40 p-2 text-sm">
              No se ha guardado: {error}
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void flush()}>
                Guardar otra vez
              </Button>
            </div>
          ) : status ? (
            <p role="status" className="text-xs text-muted-foreground" data-testid="measure-status">
              {status === "saving" ? "Guardando…" : "Guardado"}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Step({ title, done, hint, children }: { title: string; done: string | null; hint?: string; children: ReactNode }) {
  return (
    <li className="grid gap-1">
      <p>
        <strong className="font-medium">{title}</strong>: {done ?? "sin marcar"}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}
const StepButton = ({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: ReactNode }) => (
  <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled} onClick={onClick}>
    {children}
  </Button>
);

/** Un número con su margen o lo que falta. Lo que ya se ha dicho en la salida no se repite. */
function Result({ name, o, unit, like, also }: { name: string; o: Outcome; unit: string; like?: Outcome; also?: string }) {
  const said = like && !hasValue(like) ? like.missing : [];
  const own = hasValue(o) ? [] : o.missing.filter((x) => !said.includes(x));
  return (
    <div className="text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>{name}</span>
        {hasValue(o) ? <strong className="text-base tabular-nums">{text(o, unit)}</strong> : <span className="text-muted-foreground">sin número</span>}
      </p>
      {also ? <p className="text-right text-sm tabular-nums">{also}</p> : null}
      {hasValue(o) ? null : <p className="text-xs text-muted-foreground">Falta: {[...own, ...(own.length < o.missing.length ? ["lo mismo que en el ángulo de salida"] : [])].join("; ")}.</p>}
    </div>
  );
}

function Explain({ javelin, sigma, used, spanMs, fps, known, limit }: { javelin: boolean; sigma: number | null; used: number; spanMs: number; fps: number | null; known: boolean; limit: number | null }) {
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm underline">Cómo se calcula y qué no incluye el margen</summary>
      <div className="grid gap-2">
        <p>
          Trayectoria: x = x₀ + vx·t; y = y₀ + vy·t − ½·g·t², ajustada a todos los puntos por mínimos cuadrados, con el tiempo real desde la suelta. Ángulo de salida = arctan(vy ÷ vx) en la suelta, respecto a la horizontal marcada. Velocidad = √(vx² + vy²) ÷ (píxeles por metro de la escala).
        </p>
        <p>{known ? "Gravedad: 9,81 m/s², pasada a píxeles con tu escala." : "Gravedad: sin escala no se sabe cuántos píxeles son 9,81 m/s², así que se calcula con tus puntos y el margen es mayor."}</p>
        {javelin ? <p>Actitud = inclinación de cola a punta en la suelta. Ángulo de ataque = actitud − ángulo de salida.</p> : null}
        <p>
          Margen al 95 %: el valor queda dentro unas 19 de cada 20 veces. Sale de tu precisión al marcar{sigma === null ? "" : ` (${formatNum(sigma, 1)} px)`}, de los puntos{used ? ` (${used} en ${formatNum(Math.round(spanMs))} ms)` : ""}, de las marcas de la horizontal y la escala, y de los fps{fps ? ` (${formatNum(fps)}: la suelta se conoce a ± medio fotograma)` : ""}.
        </p>
        <p>
          <strong>No incluye:</strong> el error de una cámara torcida o que no esté de lado (perpendicular al lanzamiento), un lanzamiento que se va del plano, una longitud o unos fps mal dados, la deformación del objetivo ni el aire{javelin ? ", que también sostiene la jabalina" : ""}. {limit === null ? "" : `Un movimiento de la cámara menor de ${formatNum(limit, 1)} px no se detecta.`}
        </p>
      </div>
    </details>
  );
}

/** La misma suelta y los mismos fps que usa «Comparar» (v3.17). */
function ReleaseForm({ id, clip, frame, seek, fps, onSaved, onCancel }: { id: string; clip: OpenClip; frame: number; seek: (n: number) => void; fps: number | null; onSaved: (m: { releaseS: number; captureFps: number }) => void; onCancel: () => void }) {
  const [value, setValue] = useState(String(fps ?? clip.fps ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const captureFps = num(value);
  async function save() {
    setBusy(true);
    const mark = { releaseS: clip.times[frame], captureFps };
    try {
      await api(`/api/training/throw-videos/${id}`, { method: "PATCH", body: mark });
      onSaved(mark);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2" data-testid="measure-release">
      <p className="text-sm">Ve al primer fotograma en el que el implemento ya no toca la mano.</p>
      <FrameControls frame={frame} total={clip.times.length} seconds={clip.times[frame]} onSeek={seek} />
      <label className="grid gap-1 text-xs">
        Fps de grabación
        <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">Si aquí se ve a cámara lenta, pon los fps con los que grabaste (p. ej. 240). Si se ve a velocidad normal, deja {clip.fps ?? "los del fichero"}.</p>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={busy || !(captureFps >= 1 && captureFps <= 1000)} onClick={() => void save()}>
          Marcar la suelta aquí
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
