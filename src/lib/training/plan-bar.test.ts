import { describe, expect, it } from "vitest";

import type { PlanBlock, PlanRow } from "@/lib/planning/plan-import/types";

import { annotateBar, rowKgs } from "./plan-to-form";
import type { RmEntry } from "./rm";

const rm: RmEntry = { name: "Sentadilla", key: "sentadilla", kg: 127.5, perHand: false };
const row = (exercise: string, load: string, ramp = false): PlanRow => ({ exercise, sets: "3 × 5", load, rir: "", rest: "", how: "", ramp });

describe("kilos de la barra en el plan", () => {
  it("de «kg» y de %RM; nada por mano, sin RM o si no es un peso", () => {
    expect(rowKgs("80 kg", null, 2.5)).toEqual([80]);
    expect(rowKgs("83 %", rm, 2.5)).toEqual([105]);
    expect(rowKgs("33 % y 66 %", rm, 2.5)).toEqual([42.5, 85]);
    expect(rowKgs("20 kg por mano", null, 2.5)).toEqual([]);
    expect(rowKgs("2 × 20 kg cada mano", null, 2.5)).toEqual([]);
    expect(rowKgs("83 %", { ...rm, perHand: true }, 2.5)).toEqual([]);
    expect([rowKgs("83 %", null, 2.5), rowKgs("≥95 % de esfuerzo", rm, 2.5), rowKgs("-", rm, 2.5)]).toEqual([[], [], []]);
  });

  it("solo en ejercicios con barra; la rampa es del ejercicio siguiente", () => {
    const blocks: PlanBlock[] = [{ kind: "table", rows: [row("↳ Rampa", "33 % y 66 %", true), row("Sentadilla", "83 %"), row("Press con mancuernas", "20 kg")] }];
    const [b] = annotateBar(blocks, { rms: [rm], aliases: new Map(), step: 2.5, isBarbell: (n) => n === "Sentadilla" });
    expect(b.kind === "table" && b.rows.map((r) => r.bar)).toEqual([[42.5, 85], [105], undefined]);
  });
});
