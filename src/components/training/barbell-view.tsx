"use client";

import { useState } from "react";

import { formatNum } from "@/lib/format";
import { COLLAR_W, diffSides, layoutSide, type PlacedPlate, STOP_W } from "@/lib/training/barbell";
import { cn } from "@/lib/utils";

const H = 100;
const CY = H / 2;
const STAGGER = 90;

/** El número va en vertical sobre el disco; en el lado izquierdo, que es un espejo, se le da la vuelta. */
function Disc({ p, mirror }: { p: PlacedPlate; mirror: boolean }) {
  return (
    <>
      <rect width={p.w} height={p.h} y={CY - p.h / 2} rx={3} fill={p.fill} className="stroke-foreground/35" strokeWidth={0.75} />
      <text
        transform={`translate(${p.w / 2} ${CY}) ${mirror ? "scale(-1 1) " : ""}rotate(-90)`}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={11}
        fontWeight={600}
        fill={p.ink}
      >
        {formatNum(p.kg, 2)}
      </text>
    </>
  );
}

/** Entra desde el extremo con su turno, que se fija al aparecer: un cambio posterior no lo repite. */
function Plate({ p, order, end, mirror }: { p: PlacedPlate; order: number; end: number; mirror: boolean }) {
  const [born] = useState({ "--from": `${end - p.x + 8}px`, animationDelay: `${order * STAGGER}ms` } as React.CSSProperties);
  return (
    <g className="plate-move" style={{ transform: `translateX(${p.x}px)` }} data-plate={p.kg}>
      <g className="plate-in" style={born}>
        <Disc p={p} mirror={mirror} />
      </g>
    </g>
  );
}

function Side({ side, leaving, added, mirror = false, onGone }: { side: readonly number[]; leaving: PlacedPlate[]; added: string[]; mirror?: boolean; onGone: () => void }) {
  const { plates, collarX, end } = layoutSide(side);
  const [collar] = useState({ "--from": `${end - collarX + 8}px`, animationDelay: `${plates.length * STAGGER}ms` } as React.CSSProperties);
  return (
    <g>
      <rect x={0} y={CY - 5} width={end} height={10} rx={1.5} className="fill-[#aab0ba] stroke-foreground/25" strokeWidth={0.5} />
      <rect x={0} y={CY - 12} width={STOP_W} height={24} rx={1.5} className="fill-[#7d838e]" />
      {leaving.map((p) => (
        <g key={`out-${p.key}`} style={{ transform: `translateX(${p.x}px)` }}>
          <g className="plate-out" style={{ "--from": `${end - p.x + 8}px` } as React.CSSProperties} onAnimationEnd={onGone}>
            <Disc p={p} mirror={mirror} />
          </g>
        </g>
      ))}
      {plates.map((p, i) => (
        <Plate key={p.key} p={p} order={added.includes(p.key) ? added.indexOf(p.key) : i} end={end} mirror={mirror} />
      ))}
      <g className="plate-move" style={{ transform: `translateX(${collarX}px)` }} data-collar>
        <g className="plate-in" style={collar}>
          <rect y={CY - 10} width={COLLAR_W} height={20} rx={2} className="fill-[#6a707b]" />
        </g>
      </g>
    </g>
  );
}

/**
 * v3.29 F6 · La barra cargada, de frente. Los discos entran uno a uno desde los extremos, del más pesado al más ligero, y el
 * cierre al final; al cambiar el peso solo se mueven los que cambian. Es un dibujo: el texto lo pone siempre quien la usa.
 * `half` enseña un solo lado (para poner varias juntas sin que los números dejen de leerse).
 */
export function BarbellView({ side, half = false, className }: { side: readonly number[]; half?: boolean; className?: string }) {
  const key = side.join();
  const [now, setNow] = useState<{ key: string; side: readonly number[]; added: string[]; leaving: PlacedPlate[] }>({ key, side, added: [], leaving: [] });
  let shown = now;
  if (now.key !== key) {
    const d = diffSides(now.side, side);
    shown = { key, side, added: d.added, leaving: d.removed };
    setNow(shown);
  }
  const { end } = layoutSide(side);
  const width = half ? Math.max(end + 22, 150) : Math.max(2 * end + 56, 330);
  const inner = width - end;
  const gone = () => setNow((s) => (s.leaving.length ? { ...s, leaving: [] } : s));
  const sideProps = { side, leaving: shown.leaving, added: shown.added, onGone: gone };
  return (
    <svg viewBox={`0 0 ${width} ${H}`} aria-hidden className={cn("h-auto w-full", half ? "max-w-48" : "max-w-sm", className)} data-testid="barbell">
      <rect x={half ? 0 : end} y={CY - 2.5} width={half ? inner : inner - end} height={5} className="fill-[#8f96a1]" />
      {half ? null : (
        <g transform={`translate(${end} 0) scale(-1 1)`}>
          <Side {...sideProps} mirror />
        </g>
      )}
      <g transform={`translate(${inner} 0)`}>
        <Side {...sideProps} />
      </g>
    </svg>
  );
}
