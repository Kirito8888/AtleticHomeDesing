// v3.29 F3 · Articulaciones que se señalan con un marcador: no son una estructura de la figura, sino el hueso del
// esqueleto que empieza en ellas. Puro.
import type { Rgb } from "./rig-types";

export type FigureJoint = "knee" | "elbow" | "wrist" | "ankle";
export type JointId = `${FigureJoint}_${"l" | "r"}`;
export type FigureMarker = { at: JointId; color: Rgb };

/** Nombre del hueso (sin lado) y radio del marcador, en metros. */
export const JOINTS: Record<FigureJoint, { bone: string; radius: number }> = {
  knee: { bone: "shin", radius: 0.062 },
  elbow: { bone: "forearm", radius: 0.046 },
  wrist: { bone: "hand", radius: 0.038 },
  ankle: { bone: "foot", radius: 0.046 },
};
export const JOINT_IDS = (Object.keys(JOINTS) as FigureJoint[]).flatMap((j) => [`${j}_l`, `${j}_r`] as JointId[]);
