"use client";

import { useState } from "react";

import { Chips } from "@/components/form/chips";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { ComparePlayer } from "@/components/training/throw-video-player";

export type CompareOption = { id: string; label: string; implement: string; releaseS: number | null; captureFps: number | null };

/** v3.17 V2 · Elegir los dos vídeos (filtrando por implemento). Nada de esto se guarda. */
export function ThrowVideoCompare({ options, initial }: { options: CompareOption[]; initial: string }) {
  const [filter, setFilter] = useState("");
  const [a, setA] = useState(initial);
  const [b, setB] = useState("");
  // Lo marcado aquí sigue valiendo al cambiar de vídeo sin recargar la página
  const [marks, setMarks] = useState<Record<string, { releaseS: number; captureFps: number }>>({});
  if (options.length < 2) return <p className="text-sm">Necesitas al menos dos vídeos guardados. Se añaden en cada intento de una sesión de técnica hecha.</p>;

  const implement = [...new Set(options.map((o) => o.implement))];
  const pick = (value: string, set: (v: string) => void, other: string, label: string) => (
    <Select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{label}…</option>
      {options
        .filter((o) => o.id !== other && (o.id === value || !filter || o.implement === filter))
        .map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
    </Select>
  );
  const chosen = [a, b].map((id) => options.find((o) => o.id === id)).map((o) => o && { ...o, ...marks[o.id] });

  return (
    <div className="grid gap-4">
      <Card className="py-4">
        <CardContent className="grid gap-3 px-4">
          {implement.length > 1 ? <Chips label="Implemento" options={[{ value: "", label: "Todos" }, ...implement.map((i) => ({ value: i, label: i }))]} value={filter} onChange={(v) => setFilter(v ?? "")} /> : null}
          {pick(a, setA, b, "Vídeo A")}
          {pick(b, setB, a, "Vídeo B")}
        </CardContent>
      </Card>
      {chosen[0] && chosen[1] ? <ComparePlayer key={`${a}|${b}`} a={chosen[0]} b={chosen[1]} onMark={(id, m) => setMarks((x) => ({ ...x, [id]: m }))} /> : null}
    </div>
  );
}
