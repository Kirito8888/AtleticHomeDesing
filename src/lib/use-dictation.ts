"use client";

import { useState } from "react";
import { toast } from "sonner";

type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; onresult: (e: SpeechResult) => void; onend: () => void; onerror: () => void; start: () => void };

/** Dictado del navegador en español. El audio lo transcribe el navegador: a la app solo llega el texto. */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  function listen() {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return void toast.error("Este navegador no permite dictar: escríbelo en el cuadro");
    const r = new Ctor();
    r.lang = "es-ES";
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  }
  return { listening, listen };
}
