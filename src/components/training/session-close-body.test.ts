// v3.8 AT6 · cierre rápido: el RIR real nace igual al del plan, los lanzamientos por tipo se conservan y nada se inventa.
import { describe, expect, it } from "vitest";

import { closeBody, plannedRir, prefilledRir } from "@/components/training/session-close-body";
import { initialTechnical } from "@/components/training/technical-logger";
import type { SessionFormInitial } from "@/lib/training/form-initial";

const strength: SessionFormInitial = {
  type: "STRENGTH",
  date: "2026-12-10",
  title: "Fuerza",
  minutes: "60",
  rpe: null,
  notes: "",
  planned: true,
  blocks: [
    { key: "a", exerciseId: "ex1", sets: [{ reps: 5, weightKg: 40, rpe: null, isWarmup: true }, { reps: 5, weightKg: 80, rpe: null, isWarmup: false, planKg: 80, planReps: 5, planRir: 2 }, { reps: 5, weightKg: 80, rpe: null, isWarmup: false, planKg: 80, planReps: 5, planRir: 2 }] },
    { key: "b", exerciseId: "ex2", sets: [{ reps: 8, weightKg: 20, rpe: null, isWarmup: false }] },
  ],
};

describe("RIR prerrellenado con el del plan", () => {
  it("sale del plan; sin plan ni dato anterior = null (no se inventa)", () => {
    expect(plannedRir(strength.blocks![0])).toBe(2);
    expect(plannedRir(strength.blocks![1])).toBeNull();
    expect(prefilledRir(strength.blocks!)).toEqual({ ex1: 2, ex2: null });
  });
  it("sin tocar nada, el RIR real enviado es igual al planificado y solo en series de trabajo", () => {
    const b = closeBody(strength, { rpe: 7, rirByExercise: prefilledRir(strength.blocks!) }) as { status: string; sessionRpe: number; strength: { sets: Array<{ exerciseId: string; isWarmup: boolean; rir?: number }> } };
    expect(b.status).toBe("COMPLETED");
    expect(b.sessionRpe).toBe(7);
    const [warm, w1, w2, free] = b.strength.sets;
    expect(warm.rir).toBeUndefined();
    expect([w1.rir, w2.rir]).toEqual([2, 2]);
    expect(free.rir).toBeUndefined();
  });
  it("si la usuaria cambia el RIR de un ejercicio, manda el suyo", () => {
    const b = closeBody(strength, { rpe: null, rirByExercise: { ex1: 0, ex2: 3 } }) as { strength: { sets: Array<{ exerciseId: string; rir?: number }> } };
    expect(b.strength.sets.filter((s) => s.exerciseId === "ex1" && s.rir != null).map((s) => s.rir)).toEqual([0, 0]);
    expect(b.strength.sets.find((s) => s.exerciseId === "ex2")?.rir).toBe(3);
  });
});

describe("lanzamientos por tipo y vídeo", () => {
  const tech: SessionFormInitial = { type: "TECHNICAL", date: "2026-12-10", title: "", minutes: "", rpe: null, notes: "", planned: true, technical: { ...initialTechnical(), quickCounts: { FULL: 12, WARMUP: 20 } } };
  it("conserva el recuento por tipo precargado y lo cambia si se toca", () => {
    const keep = closeBody(tech, { rpe: null, rirByExercise: {}, quickCounts: { FULL: 12, WARMUP: 20 } }) as { technical: { quickCounts: Record<string, number> } };
    expect(keep.technical.quickCounts).toEqual({ FULL: 12, WARMUP: 20 });
    const edited = closeBody(tech, { rpe: null, rirByExercise: {}, quickCounts: { FULL: 9, WARMUP: null } }) as { technical: { quickCounts: Record<string, number> } };
    expect(edited.technical.quickCounts).toEqual({ FULL: 9 });
  });
  it("vídeo contado: los correctos nunca superan los revisados; sin total no hay vídeo", () => {
    const v = closeBody(tech, { rpe: null, rirByExercise: {}, quickCounts: { FULL: 5 }, videoTotal: 10, videoElbowOk: 14, videoHeadOk: 7 }) as { technical: { videoTotal: number; videoElbowOk: number; videoHeadOk: number } };
    expect(v.technical).toMatchObject({ videoTotal: 10, videoElbowOk: 10, videoHeadOk: 7 });
    const none = closeBody(tech, { rpe: null, rirByExercise: {}, quickCounts: { FULL: 5 }, videoTotal: null }) as { technical: { videoTotal: number | null; videoElbowOk: number | null } };
    expect(none.technical).toMatchObject({ videoTotal: null, videoElbowOk: null });
  });
  it("un tipo sin datos que cerrar da un mensaje, no un cuerpo", () => {
    expect(typeof closeBody({ ...tech, type: "TRACK", technical: undefined }, { rpe: null, rirByExercise: {} })).toBe("string");
  });
});
