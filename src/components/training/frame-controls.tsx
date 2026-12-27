"use client";

import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";

/** v3.16 V1 · Barra y botones −10/−1/+1/+10, como los del medidor de salto. */
export function FrameControls({ frame, total, seconds, disabled, onSeek }: { frame: number; total: number; seconds: number; disabled?: boolean; onSeek: (n: number) => void }) {
  const text = `Fotograma ${frame + 1} de ${total}, ${formatNum(seconds, 2)} s`;
  return (
    <div className="grid gap-2">
      <p className="text-sm tabular-nums" data-testid="frame-readout">
        Fotograma <strong>{frame + 1}</strong> de {total} · {formatNum(seconds, 2)} s
      </p>
      <input type="range" min={0} max={Math.max(0, total - 1)} step={1} value={frame} disabled={disabled} onChange={(e) => onSeek(Number(e.target.value))} aria-label="Fotograma" aria-valuetext={text} className="h-11 w-full" />
      <div className="flex gap-2" role="group" aria-label="Avance fotograma a fotograma">
        {[-10, -1, 1, 10].map((d) => (
          <Button key={d} type="button" variant="outline" className="min-h-11 flex-1 tabular-nums" disabled={disabled} aria-label={`${d > 0 ? "Avanzar" : "Retroceder"} ${Math.abs(d)} ${Math.abs(d) === 1 ? "fotograma" : "fotogramas"}`} onClick={() => onSeek(frame + d)}>
            {d > 0 ? `+${d}` : `−${-d}`}
          </Button>
        ))}
      </div>
    </div>
  );
}
