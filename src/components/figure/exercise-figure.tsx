"use client";

import { useState } from "react";

import { BodyMap } from "@/components/form/body-map";
import type { FigureBody } from "@/lib/figure/rig-types";
import { BODY_AREA_LABEL, type BodyAreaName } from "@/lib/recovery/injury-rules";

import { BodyFigure } from "./body-figure";

/** Figura de la ficha de ejercicio (F1: girar y nombrar músculos). */
export function ExerciseFigure({ body }: { body: FigureBody }) {
  const [area, setArea] = useState<BodyAreaName | null>(null);
  return (
    <BodyFigure
      body={body}
      label="Figura del cuerpo en 3D"
      fallback={
        <div className="grid w-full gap-1">
          <BodyMap marked={area ? [area] : []} onPick={setArea} />
          <p aria-live="polite" className="text-center text-sm font-medium">{area ? BODY_AREA_LABEL[area] : ""}</p>
        </div>
      }
    />
  );
}
