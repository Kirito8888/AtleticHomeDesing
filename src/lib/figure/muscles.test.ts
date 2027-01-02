import { describe, expect, it } from "vitest";

import { MUSCLE_UNITS } from "@/lib/training/muscle-units";
import { MUSCLES } from "@/lib/training/weekly-sets";

import { describeWorked, mergeWorked, MUSCLE_STRUCTURES, muscleIds, muscleOf, ROLE_RGB, workedPaint, workedText } from "./muscles";
import { STRUCTURE_IDS } from "./palette";

describe("músculos → figura", () => {
  it("cada grupo tiene estructuras que existen, a los dos lados y sin repetirse en otro", () => {
    const all = MUSCLE_UNITS.flatMap((m) => MUSCLE_STRUCTURES[m]);
    expect(new Set(all).size).toBe(all.length);
    for (const m of MUSCLES) expect(muscleIds(m).length, m).toBeGreaterThan(0);
    for (const b of all) expect(STRUCTURE_IDS.has(`${b}_l`) && STRUCTURE_IDS.has(`${b}_r`), b).toBe(true);
  });

  it("press de banca: pecho en rojo, tríceps y hombros en naranja, lo demás sin pintar", () => {
    const p = new Map(workedPaint({ primary: ["CHEST"], secondary: ["TRICEPS", "SHOULDERS"] }));
    expect(p.get("pectoralis_major_sternocostal_l")).toEqual(ROLE_RGB.primary);
    expect(p.get("triceps_long_r")).toEqual(ROLE_RGB.secondary);
    expect(p.has("soleus_r")).toBe(false);
  });

  it("«cuerpo entero» pinta todos los grupos, y como secundario no tapa al principal", () => {
    expect(workedPaint({ primary: ["FULL_BODY"], secondary: [] }).length).toBe(MUSCLES.filter((m) => m !== "FULL_BODY").flatMap(muscleIds).length);
    const p = new Map(workedPaint({ primary: ["QUADS"], secondary: ["FULL_BODY"] }));
    expect(p.get("rectus_femoris_l")).toEqual(ROLE_RGB.primary);
    expect(p.get("soleus_l")).toEqual(ROLE_RGB.secondary);
  });

  it("la sesión: principal en un ejercicio manda sobre secundario en otro, y sin grupo no se inventa", () => {
    const w = mergeWorked([
      { primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE"] },
      { primaryMuscle: "GLUTES", secondaryMuscles: ["HAMSTRINGS"] },
      { primaryMuscle: null, secondaryMuscles: ["CHEST"] },
    ]);
    expect(w).toEqual({ primary: ["QUADS", "GLUTES"], secondary: ["CORE", "HAMSTRINGS"] });
    expect(workedText(w)).toBe("Principales: cuádriceps, glúteos. Secundarios: core, isquios.");
    expect(workedText({ primary: [], secondary: [] })).toBe("Sin músculos asignados.");
  });

  it("con el detalle del catálogo pinta dorsales y trapecio por separado, y los músculos sin grupo", () => {
    const row = mergeWorked([{ primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], primaryDetail: ["LATS"], secondaryDetail: ["TRAPS", "BICEPS"] }]);
    expect(row).toEqual({ primary: ["LATS"], secondary: ["BICEPS", "TRAPS"] });
    expect(mergeWorked([{ primaryMuscle: null, primaryDetail: ["ADDUCTORS"], secondaryDetail: [] }])).toEqual({ primary: ["ADDUCTORS"], secondary: [] });
    // Con «Espalda» entera en otro ejercicio, los trozos sobran
    expect(mergeWorked([{ primaryMuscle: "BACK" }, { primaryMuscle: "BACK", primaryDetail: ["LATS"], secondaryDetail: ["TRAPS"] }])).toEqual({ primary: ["BACK"], secondary: [] });
  });

  it("al tocar dice la estructura y su papel", () => {
    const w = { primary: ["CHEST" as const], secondary: ["TRICEPS" as const] };
    expect(describeWorked("triceps_long_l", w)).toBe("Tríceps, cabeza larga, lado izquierdo · secundario");
    expect(describeWorked("sternum", w)).toBe("Esternón");
    expect(muscleOf("patella_l")).toBeNull();
  });
});
