import { describe, expect, it } from "vitest";

import { BODY_AREA_LABEL } from "@/lib/recovery/injury-rules";

import { AREA_STRUCTURES, areaAt, describePain, painPaint, toggleSide } from "./pain-map";
import { STRUCTURE_IDS } from "./palette";
import type { Rgb } from "./rig-types";

const S: Rgb[] = [[1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]];

describe("molestias sobre la figura", () => {
  it("todas las zonas menos «Otra» tienen sitio, con estructuras que existen y sin repetir", () => {
    expect(Object.keys(AREA_STRUCTURES).sort()).toEqual(Object.keys(BODY_AREA_LABEL).filter((a) => a !== "OTHER").sort());
    const all = Object.values(AREA_STRUCTURES).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const b of all) expect(STRUCTURE_IDS.has(b) || STRUCTURE_IDS.has(`${b}_l`), b).toBe(true);
    for (const a of ["ELBOW", "ANKLE", "KNEE", "WRIST_HAND"] as const) expect(painPaint([{ area: a, side: "LEFT", pain: 5 }], S).markers).toHaveLength(1);
  });

  it("pinta solo el lado apuntado y con el color de su dolor; sin lado, los dos", () => {
    const one = painPaint([{ area: "HAMSTRING", side: "RIGHT", pain: 8 }], S).paint;
    expect(one.length).toBeGreaterThan(0);
    expect(one.every(([id, c]) => id.endsWith("_r") && c === S[2])).toBe(true);
    expect(painPaint([{ area: "KNEE", side: null, pain: 2 }], S).markers).toEqual([{ at: "knee_l", color: S[0] }, { at: "knee_r", color: S[0] }]);
  });

  it("dos molestias en la misma articulación: manda la más fuerte; «Otra» no se dibuja", () => {
    expect(painPaint([{ area: "ANKLE", side: "LEFT", pain: 2 }, { area: "ANKLE", side: "BOTH", pain: 9 }], S).markers).toEqual([{ at: "ankle_l", color: S[3] }, { at: "ankle_r", color: S[3] }]);
    expect(painPaint([{ area: "OTHER", side: null, pain: 9 }], S)).toEqual({ paint: [], markers: [] });
  });

  it("lo tocado da zona y lado, y dice cuando no hay zona", () => {
    expect(areaAt("joint_elbow_l")).toEqual({ area: "ELBOW", side: "LEFT" });
    expect(areaAt("vastus_lateralis_r")).toEqual({ area: "QUADRICEPS", side: "RIGHT" });
    expect(describePain("joint_knee_r")).toBe("Rodilla, lado derecho");
    expect(areaAt("tibialis_anterior_l")).toBeNull();
    expect(describePain("tibialis_anterior_l")).toMatch(/no tiene zona propia. Usa «Otra»/);
  });

  it("tocar otra vez quita, suma el otro lado o concreta", () => {
    expect(toggleSide("LEFT", "LEFT")).toBeNull();
    expect(toggleSide("LEFT", "RIGHT")).toEqual({ side: "BOTH" });
    expect(toggleSide("BOTH", "LEFT")).toEqual({ side: "RIGHT" });
    expect(toggleSide(null, "RIGHT")).toEqual({ side: "RIGHT" });
  });
});
