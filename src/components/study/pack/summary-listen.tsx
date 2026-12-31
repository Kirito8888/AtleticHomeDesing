"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { Summary } from "@/lib/study/pack-schema";
import { type ListenScope, pickVoice, summaryToSpeech } from "@/lib/study/speech";

const noop = () => () => {};

/** v3.25 · «Escuchar» con la voz del móvil. Pausa = parar y recordar la frase (pause/resume no es fiable en móviles). */
export function SummaryListen({ summary }: { summary: Summary }) {
  const supported = useSyncExternalStore(noop, () => "speechSynthesis" in window, () => true);
  const [scope, setScope] = useState<ListenScope>("all");
  const [rate, setRate] = useState("1");
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [remote, setRemote] = useState(false);
  const run = useRef(0);
  const lines = summaryToSpeech(summary, scope);

  useEffect(
    () => () => {
      run.current++;
      window.speechSynthesis?.cancel();
    },
    [],
  );

  function speak(from: number, speed = rate) {
    const synth = window.speechSynthesis;
    const id = ++run.current;
    synth.cancel();
    const voice = pickVoice(synth.getVoices());
    setRemote(!!voice && !voice.localService);
    setPlaying(true);
    const next = (i: number) => {
      if (id !== run.current) return;
      if (i >= lines.length) {
        setPlaying(false);
        setAt(0);
        return;
      }
      setAt(i);
      const u = new SpeechSynthesisUtterance(lines[i]);
      u.lang = voice?.lang ?? "es-ES";
      if (voice) u.voice = voice;
      u.rate = Number(speed);
      u.onend = () => next(i + 1);
      u.onerror = () => {
        if (id === run.current) setPlaying(false);
      };
      synth.speak(u);
    };
    next(from);
  }
  function stop(reset: boolean) {
    run.current++;
    window.speechSynthesis.cancel();
    setPlaying(false);
    if (reset) setAt(0);
  }

  if (!supported) return <p className="text-sm text-muted-foreground">Este navegador no puede leer en voz alta.</p>;
  return (
    <section aria-label="Escuchar el resumen" className="grid gap-2 rounded-lg border p-3 text-sm" data-testid="summary-listen">
      <div className="flex flex-wrap items-center gap-2">
        {playing ? (
          <Button type="button" className="min-h-11" onClick={() => stop(false)}>
            ⏸ Pausar
          </Button>
        ) : (
          <Button type="button" className="min-h-11" onClick={() => speak(at)}>
            {at > 0 ? "▶ Seguir" : "▶ Escuchar"}
          </Button>
        )}
        {playing || at > 0 ? (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => stop(true)}>
            ⏹ Parar
          </Button>
        ) : null}
        <Select
          aria-label="Qué escuchar"
          className="min-h-11 w-auto"
          value={scope}
          onChange={(e) => {
            stop(true);
            setScope(e.target.value as ListenScope);
          }}
        >
          <option value="all">Todo el resumen</option>
          <option value="ten">Solo 10 minutos</option>
        </Select>
        <Select
          aria-label="Velocidad"
          className="min-h-11 w-auto"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value);
            if (playing) speak(at, e.target.value);
          }}
        >
          {["0.8", "1", "1.25", "1.5"].map((r) => (
            <option key={r} value={r}>
              ×{r.replace(".", ",")}
            </option>
          ))}
        </Select>
      </div>
      {playing || at > 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="listen-progress">
          Frase {at + 1} de {lines.length}: {lines[at]}
        </p>
      ) : null}
      {remote ? <p className="text-xs text-muted-foreground">Tu navegador solo ofrece una voz en línea: el texto puede pasar por su proveedor.</p> : null}
    </section>
  );
}
