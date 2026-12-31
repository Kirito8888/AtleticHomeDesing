"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Chips } from "@/components/form/chips";
import type { CompareOption } from "@/components/training/throw-video-compare";
import { FrameControls } from "@/components/training/frame-controls";
import { OverlayCanvas } from "@/components/training/throw-video-overlay";
import { useVideoSlot, type VideoSlot } from "@/components/training/throw-video-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatNum } from "@/lib/format";
import { frameGap, frameOf, instantAt, playbackRate, position, timeline, toFile, track, type Track } from "@/lib/training/throw-video-sync";
import { cn } from "@/lib/utils";

const SPEEDS = [
  { value: 1, label: "1×" },
  { value: 0.5, label: "0,5×" },
  { value: 0.25, label: "0,25×" },
  { value: 0.1, label: "0,1×" },
];
type Mark = { releaseS: number; captureFps: number };
const LETTERS = ["A", "B"];

/**
 * v3.17 V2 · Los dos vídeos con un solo control. Reloj común en segundos reales, suelta en 0 (`throw-video-sync.ts`). En
 * pausa y paso a paso cada vídeo se coloca en su fotograma exacto; al reproducir se corrige la deriva y, si el navegador no
 * puede con los dos, se avanza a saltos (buscando en ambos) sin perder la alineación.
 */
export function ComparePlayer({ a, b, onMark }: { a: CompareOption; b: CompareOption; onMark: (id: string, m: Mark) => void }) {
  const slots = [useVideoSlot(a.id), useVideoSlot(b.id)];
  const options = [a, b];
  const [clock, setClock] = useState(0);
  const [offset, setOffset] = useState(0);
  const [speed, setSpeed] = useState(0.25);
  const [playing, setPlaying] = useState(false);
  const [stepMode, setStepMode] = useState(false);
  const [full, setFull] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [view, setView] = useState<"side" | "overlay">("side");

  const needsMark = (i: number) => options[i].releaseS === null || options[i].captureFps === null || editing === i;
  const loading = slots.some((s) => !s.error && !s.ready);
  const pending = slots.some((s, i) => !s.error && needsMark(i));

  const built = slots.map((s, i) => (s.ready && s.clip && !s.error && !needsMark(i) ? track(s.clip, options[i].releaseS!, options[i].captureFps, i ? offset : 0) : null));
  const tracks = built.filter((t): t is Track => t !== null);
  const key = tracks.map((t) => `${t.releaseS}/${t.scale}/${t.times.length}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` resume las pistas, que son objetos nuevos en cada render
  const line = useMemo(() => timeline(tracks), [key]);
  const usable = !loading && !pending && line.length > 0;

  // El bucle de reproducción lee lo último sin reiniciarse
  const live = useRef({ slots, built, line, speed, clock });
  useEffect(() => {
    live.current = { slots, built, line, speed, clock };
  });

  /** Coloca cada vídeo en el fotograma que toca en el instante `t`. */
  function show(t: number, withTracks: (Track | null)[] = built) {
    setClock(t);
    live.current.slots.forEach((s, i) => {
      const tr = withTracks[i];
      if (tr) s.seek(frameOf(tr, t));
    });
  }

  // Al cambiar las pistas (listas, desfase o marca nueva) se recoloca en el instante actual
  useEffect(() => {
    if (!usable) return;
    const t = line[instantAt(line, live.current.clock)];
    show(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, usable]);

  useEffect(() => {
    if (!playing) return;
    const from = live.current.clock;
    const start = performance.now();
    const seen = live.current.slots.map(() => ({ at: -1, since: start }));
    let jumps = 0;
    let raf = 0;
    let stopped = false;
    const fallback = () => {
      if (stopped) return;
      stopped = true;
      live.current.slots.forEach((s) => s.video.current?.pause());
      setStepMode(true);
      setPlaying(false);
      // Vuelve a arrancar, ya paso a paso, desde donde iba
      setTimeout(() => setPlaying(true), 0);
    };
    function tick(now: number) {
      const { slots, built, line, speed } = live.current;
      const t = from + (Math.max(0, now - start) / 1000) * speed;
      const end = line[line.length - 1];
      if (t >= end) {
        setPlaying(false);
        return show(end, built);
      }
      if (stepMode) {
        // Solo avanza cuando los dos han terminado de colocarse: nunca se separan
        if (slots.every((s, i) => !built[i] || !s.video.current?.seeking)) show(line[instantAt(line, t)], built);
      } else {
        setClock(t);
        slots.forEach((s, i) => {
          const tr = built[i];
          const v = s.video.current;
          if (!tr || !v) return;
          if (position(tr, t) !== "in") return s.seek(frameOf(tr, t));
          const want = toFile(tr, t);
          const rate = playbackRate(tr, speed);
          // Deriva en segundos de reloj de pared: poca se corrige cambiando la velocidad; mucha, saltando
          const drift = ((v.currentTime - want) * tr.scale) / speed;
          try {
            if (v.paused) {
              v.currentTime = want;
              v.playbackRate = rate;
              // Pausar mientras arrancaba no es un fallo del móvil
              v.play().catch((e: Error) => e.name !== "AbortError" && fallback());
            } else if (Math.abs(drift) > 0.3 && !v.seeking) {
              v.currentTime = want;
              if (++jumps > 4) fallback();
            } else {
              const tuned = rate * (1 - Math.max(-0.15, Math.min(0.15, drift)));
              if (Math.abs(v.playbackRate - tuned) > rate * 0.02) v.playbackRate = tuned;
            }
          } catch {
            return fallback(); // velocidad que este navegador no admite
          }
          s.follow();
          // Un vídeo parado mientras el reloj corre: el móvil no puede con los dos
          if (v.currentTime !== seen[i].at) seen[i] = { at: v.currentTime, since: now };
          else if (now - seen[i].since > 1500) fallback();
        });
      }
      if (!stopped) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, stepMode]);

  function pause() {
    setPlaying(false);
    show(line[instantAt(line, live.current.clock)]);
  }
  function play() {
    if (clock >= line[line.length - 1] - 1e-6) show(line[0]); // al final, vuelve a empezar
    setPlaying(true);
  }
  function step(n: number) {
    setPlaying(false);
    const i = Math.max(0, Math.min(line.length - 1, instantAt(line, live.current.clock) + n));
    show(line[i]);
  }
  const nudge = (dir: number) => {
    setPlaying(false);
    setOffset((o) => o + dir * Math.min(...tracks.map(frameGap)));
  };

  const sizes = slots.map((s) => s.size);
  // Marcando van apilados: en media pantalla los botones de fotograma no caben
  const sideBySide = !pending && sizes.every((s) => !s || s.h > s.w) && sizes.some(Boolean);

  const overlay = view === "overlay" && full === null && usable && tracks.length === 2;

  return (
    <div className={cn("grid gap-3", full !== null && "fixed inset-0 z-50 content-start overflow-y-auto bg-background p-3")} data-testid="compare">
      {full !== null ? (
        <div className="flex gap-2">
          <Chips label="Ver" options={LETTERS.map((l, i) => ({ value: i, label: `Vídeo ${l}` }))} value={full} onChange={(v) => v !== null && setFull(v)} />
          <Button type="button" variant="outline" className="ml-auto min-h-11" onClick={() => setFull(null)}>
            Ver los dos
          </Button>
        </div>
      ) : null}
      {usable && tracks.length === 2 && full === null ? (
        <Chips
          label="Cómo verlos"
          options={[
            { value: "side", label: "Por separado" },
            { value: "overlay", label: "Superpuestos" },
          ]}
          value={view}
          onChange={(v) => v && setView(v as "side" | "overlay")}
        />
      ) : null}
      {overlay ? <OverlayCanvas a={slots[0].video} b={slots[1].video} /> : null}
      <div className={cn("grid gap-2", full === null && (sideBySide ? "grid-cols-2" : "sm:grid-cols-2"))} data-testid="compare-videos" data-layout={sideBySide ? "side" : "stacked"}>
        {slots.map((s, i) => (
          <Pane
            key={options[i].id}
            slot={s}
            letter={LETTERS[i]}
            option={options[i]}
            hidden={full !== null && full !== i}
            full={full !== null}
            overlay={overlay}
            outside={built[i] && usable ? position(built[i], clock) : "in"}
            marking={needsMark(i) && !s.error}
            onSaved={(m) => {
              onMark(options[i].id, m);
              setEditing(null);
              setClock(0);
              live.current.clock = 0;
            }}
            onCancel={editing === i ? () => setEditing(null) : undefined}
            onEdit={() => {
              setPlaying(false);
              setEditing(i);
            }}
            onFull={() => setFull(i)}
          />
        ))}
      </div>

      {loading ? <p role="status" className="text-sm">Cargando los vídeos…</p> : null}
      {pending && !loading ? <p role="status" className="text-sm">Marca la suelta y confirma los fps de cada vídeo para alinearlos.</p> : null}
      {usable ? (
        <div className="grid gap-3 rounded-md border p-3" data-testid="compare-controls">
          <p className="text-sm tabular-nums" data-testid="compare-clock">
            {formatNum(Math.round(clock * 1000) || 0)} ms respecto a la suelta
          </p>
          <input type="range" min={0} max={line.length - 1} step={1} value={instantAt(line, clock)} onChange={(e) => step(Number(e.target.value) - instantAt(line, live.current.clock))} aria-label="Instante" aria-valuetext={`${Math.round(clock * 1000)} milisegundos respecto a la suelta`} className="h-11 w-full" />
          <div className="flex gap-2" role="group" aria-label="Avance paso a paso">
            {[-10, -1, 1, 10].map((d) => (
              <Button key={d} type="button" variant="outline" className="min-h-11 flex-1 tabular-nums" aria-label={`${d > 0 ? "Avanzar" : "Retroceder"} ${Math.abs(d)} ${Math.abs(d) === 1 ? "paso" : "pasos"}`} onClick={() => step(d)}>
                {d > 0 ? `+${d}` : `−${-d}`}
              </Button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button type="button" className="min-h-11 flex-1" onClick={playing ? pause : play}>
              {playing ? "Pausar" : "Reproducir"}
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => step(instantAt(line, 0) - instantAt(line, live.current.clock))}>
              Ir a la suelta
            </Button>
          </div>
          <Chips label="Velocidad" options={SPEEDS} value={speed} onChange={(v) => {
            if (!v) return;
            if (playing) pause();
            setSpeed(v);
          }} />
          {stepMode ? <p role="status" className="text-xs text-muted-foreground" data-testid="step-mode">Este móvil no puede reproducir los dos a la vez: avanzan a saltos, sin perder la alineación.</p> : null}
          {tracks.length === 2 ? (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ajuste del desfase">
              <span className="text-sm tabular-nums" data-testid="compare-offset">
                Desfase de B: {offset > 0 ? "+" : ""}
                {formatNum(Math.round(offset * 1000) || 0)} ms
              </span>
              <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label="Retrasar el vídeo B" onClick={() => nudge(-1)}>
                B −
              </Button>
              <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label="Adelantar el vídeo B" onClick={() => nudge(1)}>
                B +
              </Button>
              {offset !== 0 ? (
                <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setOffset(0)}>
                  Quitar
                </Button>
              ) : null}
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            La suelta se marca en un fotograma: el margen es de ±{formatNum(Math.round((Math.max(...tracks.map(frameGap)) * 1000) / 2))} ms.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Pane({ slot, letter, option, hidden, full, overlay, outside, marking, onSaved, onCancel, onEdit, onFull }: { slot: VideoSlot; letter: string; option: CompareOption; hidden: boolean; full: boolean; overlay: boolean; outside: "before" | "in" | "after"; marking: boolean; onSaved: (m: Mark) => void; onCancel?: () => void; onEdit: () => void; onFull: () => void }) {
  const { video, onSeeked, src, clip, error, ready, frame } = slot;
  return (
    // Oculto sin `display:none`: el vídeo sigue pintando y colocándose
    <figure className={cn("grid min-w-0 content-start gap-2", hidden && "pointer-events-none invisible absolute -z-10 h-px overflow-hidden")} data-testid={`pane-${letter}`} aria-hidden={hidden || undefined}>
      <figcaption className="text-xs">
        <strong>{letter}</strong> · {option.label}
      </figcaption>
      {error ? (
        <p role="status" className="rounded-md border p-3 text-sm">
          {error}.
        </p>
      ) : null}
      {src && !error ? (
        <video
          ref={video}
          src={src}
          playsInline
          muted
          preload="auto"
          onLoadedData={(e) => slot.onLoaded(e.currentTarget)}
          onSeeked={onSeeked}
          onError={slot.onError}
          // Superpuestos: el vídeo sigue en la página (lo pinta el lienzo), sin ocupar sitio
          className={overlay ? "pointer-events-none absolute -z-10 h-px w-px opacity-0" : cn("w-full rounded-md bg-black object-contain", full ? "max-h-[55vh]" : "max-h-[50vh]")}
          aria-label={`Vídeo ${letter}`}
        />
      ) : null}
      {outside !== "in" && !error ? <p className="text-xs text-muted-foreground">{outside === "before" ? "Fuera del vídeo: aún no empieza." : "Fuera del vídeo: ya terminó."}</p> : null}
      {marking && ready && clip ? (
        <MarkForm slot={slot} letter={letter} option={option} onSaved={onSaved} onCancel={onCancel} />
      ) : ready && clip && !error ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className="w-full text-xs tabular-nums text-muted-foreground" data-testid={`frame-${letter}`}>
            Fotograma {frame + 1} de {clip.times.length} · grabado a {formatNum(option.captureFps!)} fps
          </span>
          <Button type="button" size="sm" variant="ghost" className="min-h-11 px-2" aria-label={`Cambiar suelta del vídeo ${letter}`} onClick={onEdit}>
            Suelta
          </Button>
          {!full && !overlay ? (
            <Button type="button" size="sm" variant="ghost" className="min-h-11 px-2" aria-label={`Ampliar el vídeo ${letter} a pantalla completa`} onClick={onFull}>
              Ampliar
            </Button>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}

/** Se marca la suelta en su fotograma y se confirman los fps de grabación (el fichero no los dice si el iPhone lo convirtió). */
function MarkForm({ slot, letter, option, onSaved, onCancel }: { slot: VideoSlot; letter: string; option: CompareOption; onSaved: (m: Mark) => void; onCancel?: () => void }) {
  const clip = slot.clip!;
  const [fps, setFps] = useState(String(option.captureFps ?? clip.fps ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const value = Number(fps.replace(",", "."));

  // Al volver a marcar, empieza en la suelta que había
  const { seek } = slot;
  useEffect(() => {
    if (option.releaseS !== null) seek(clip.times.findIndex((t) => t >= option.releaseS! - 1e-4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    const mark = { releaseS: clip.times[slot.frame], captureFps: value };
    try {
      await api(`/api/training/throw-videos/${option.id}`, { method: "PATCH", body: mark });
      onSaved(mark);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2" data-testid={`mark-${letter}`}>
      <FrameControls frame={slot.frame} total={clip.times.length} seconds={clip.times[slot.frame]} onSeek={slot.seek} />
      <label className="grid gap-1 text-xs">
        Fps de grabación (vídeo {letter})
        <Input inputMode="decimal" value={fps} onChange={(e) => setFps(e.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">Si aquí se ve a cámara lenta, pon los fps con los que grabaste (p. ej. 240). Si se ve a velocidad normal, deja {clip.fps ?? "los del fichero"}.</p>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="button" className="min-h-11" disabled={busy || !(value >= 1 && value <= 1000)} onClick={() => void save()}>
        Marcar la suelta aquí
      </Button>
      {onCancel ? (
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
          Cancelar
        </Button>
      ) : null}
    </div>
  );
}
