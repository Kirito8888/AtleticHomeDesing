// v3.29 F3 · Molestias sobre la figura: zona del cuerpo ↔ estructuras y articulaciones. Puro. Es salud: nunca a la IA.
import { BODY_AREA_LABEL, type BodyAreaName, painLevel } from "@/lib/recovery/injury-rules";

import type { FigureJoint, FigureMarker } from "./joints";
import { bothSides, FIGURE_GROUPS, splitId, structureLabel } from "./names";
import { type FigurePaint, STRUCTURE_IDS } from "./palette";
import type { Rgb } from "./rig-types";

export type BodySide = "LEFT" | "RIGHT" | "BOTH" | null;
export type PainItem = { area: BodyAreaName; side: BodySide; pain: number };
type Drawn = Exclude<BodyAreaName, "OTHER">;

const group = (...keys: string[]) => FIGURE_GROUPS.filter((g) => keys.includes(g.key)).flatMap((g) => Object.keys(g.members));

/** Estructuras (sin lado) de cada zona; ninguna en dos. «Otra» no se dibuja. La espinilla no tiene zona propia en la app. */
export const AREA_STRUCTURES: Record<Drawn, readonly string[]> = {
  HEAD_NECK: [...group("neck"), "head", "skull", "mandible", "hyoid_bone", "cervical_vertebrae"],
  SHOULDER: [...group("shoulders", "rotator_cuff"), "clavicle"],
  ELBOW: [],
  WRIST_HAND: group("hands"),
  CHEST: [...group("chest", "serratus"), "sternum", "ribs", "costal_cartilage"],
  UPPER_BACK: [...group("traps", "lats", "upper_back"), "scapula", "thoracic_vertebrae"],
  LOWER_BACK: [...group("lower_back"), "quadratus_lumborum", "thoracolumbar_fascia", "lumbar_vertebrae"],
  ABDOMEN: [...group("abs"), "transversus_abdominis", "linea_alba"],
  HIP_GROIN: [...group("hip", "adductors"), "pelvic_floor", "hip_bone"],
  GLUTE: [...group("glutes"), "sacrum"],
  HAMSTRING: group("hamstrings"),
  QUADRICEPS: [...group("quads"), "iliotibial_tract"],
  KNEE: ["patella", "patellar_ligament"],
  CALF: group("calves"),
  ACHILLES: ["calcaneal_tendon"],
  ANKLE: [],
  FOOT: group("feet"),
};
const AREA_JOINT: Partial<Record<Drawn, FigureJoint>> = { ELBOW: "elbow", WRIST_HAND: "wrist", KNEE: "knee", ANKLE: "ankle" };

const BY_BASE = new Map((Object.entries(AREA_STRUCTURES) as Array<[Drawn, readonly string[]]>).flatMap(([a, list]) => list.map((b) => [b, a] as const)));
const BY_JOINT = new Map<string, Drawn>(Object.entries(AREA_JOINT).map(([a, j]) => [`joint_${j}`, a as Drawn]));

/** Zona y lado de lo tocado (estructura o articulación). `null`: esa parte no tiene zona en la app. */
export function areaAt(id: string): { area: BodyAreaName; side: BodySide } | null {
  const { base, side } = splitId(id);
  const area = BY_JOINT.get(base) ?? BY_BASE.get(base);
  return area ? { area, side: side === "left" ? "LEFT" : side === "right" ? "RIGHT" : null } : null;
}

export function describePain(id: string): string {
  const at = areaAt(id);
  if (!at) return `${structureLabel(id)}: no tiene zona propia. Usa «${BODY_AREA_LABEL.OTHER}» en la lista.`;
  return `${BODY_AREA_LABEL[at.area]}${at.side ? `, lado ${at.side === "LEFT" ? "izquierdo" : "derecho"}` : ""}`;
}

const SUFFIX = { LEFT: ["_l"], RIGHT: ["_r"], BOTH: ["_l", "_r"] } as const;
/** Sin lado apuntado se pintan los dos: no se elige uno a ojo. */
const sides = (s: BodySide) => SUFFIX[s ?? "BOTH"];

/** Color y marcadores de las molestias; en una zona repetida manda el dolor más alto. `scale`: los 4 colores de la escala. */
export function painPaint(items: readonly PainItem[], scale: readonly Rgb[]): { paint: FigurePaint; markers: FigureMarker[] } {
  const paint: Array<readonly [string, Rgb]> = [];
  const markers = new Map<string, FigureMarker>();
  for (const i of [...items].sort((a, b) => b.pain - a.pain)) {
    if (i.area === "OTHER") continue;
    const color = scale[Math.max(1, painLevel(i.pain)) - 1];
    const ends = sides(i.side);
    for (const id of bothSides(AREA_STRUCTURES[i.area], STRUCTURE_IDS)) if (!/_[lr]$/.test(id) || ends.some((e) => id.endsWith(e))) paint.push([id, color]);
    const joint = AREA_JOINT[i.area];
    if (joint)
      for (const e of ends) {
        const id = `${joint}${e}` as FigureMarker["at"];
        if (!markers.has(id)) markers.set(id, { at: id, color });
      }
  }
  return { paint, markers: [...markers.values()] };
}

/** Al tocar una zona ya marcada: el mismo lado la quita, el otro suma y sin lado se concreta. `null` = quitar. */
export function toggleSide(current: BodySide, tapped: BodySide): { side: BodySide } | null {
  if (!tapped || current === tapped) return null;
  if (!current) return { side: tapped };
  if (current === "BOTH") return { side: tapped === "LEFT" ? "RIGHT" : "LEFT" };
  return { side: "BOTH" };
}
