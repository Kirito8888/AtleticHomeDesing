"use client";

import { useMemo } from "react";

import { MuscleSilhouette } from "@/components/form/body-map";
import { describeWorked, muscleNames, ROLE_LABEL, ROLE_RGB, rgbCss, roleByUnit, type Worked, workedPaint, workedText } from "@/lib/figure/muscles";
import type { FigureBody, MotionId } from "@/lib/figure/rig-types";
import { MUSCLE_UNITS } from "@/lib/training/muscle-units";

import { BodyFigure } from "./body-figure";

const ROLES = ["primary", "secondary"] as const;

/** Leyenda y lista a la vez: color, papel y nombres. Vale sola, sin la figura. */
export function WorkedList({ worked }: { worked: Worked }) {
  const rows = ROLES.filter((r) => worked[r].length);
  if (!rows.length) return null;
  return (
    <dl className="grid gap-1.5 text-sm" data-testid="worked-muscles">
      {rows.map((r) => (
        <div key={r} className="flex items-baseline gap-2">
          <span aria-hidden className="size-3 shrink-0 self-center rounded-full ring-1 ring-border" style={{ background: rgbCss(ROLE_RGB[r]) }} />
          <dt className="text-muted-foreground">{ROLE_LABEL[r]}</dt>
          <dd className="font-medium">{muscleNames(worked[r])}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Músculos principales y secundarios sobre la figura, con su leyenda y su lista. */
export function MuscleFigure({ body, worked, motion }: { body: FigureBody; worked: Worked; motion?: MotionId }) {
  const paint = useMemo(() => workedPaint(worked), [worked]);
  const roles = roleByUnit(worked);
  const colors = Object.fromEntries(MUSCLE_UNITS.flatMap((p) => (roles[p] ? [[p, rgbCss(ROLE_RGB[roles[p]])]] : [])));
  const label = `Figura del cuerpo. ${workedText(worked)}`;
  return (
    <div className="grid gap-3">
      <WorkedList worked={worked} />
      <BodyFigure body={body} motion={motion} paint={paint} label={label} describe={(id) => describeWorked(id, worked)} fallback={<MuscleSilhouette colors={colors} label={label} />} />
    </div>
  );
}
