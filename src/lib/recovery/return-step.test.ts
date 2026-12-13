// v3.7 AT2 · evaluador puro del escalón de la vuelta tras lesión. Protocolo y historiales sintéticos; sin cifras reales.
import { describe, expect, it } from "vitest";

import { clampPhase, defaultProtocol, protocolCapRules, protocolPhasesSchema, type ProtocolPhases } from "./return-protocol";
import { returnStep, type StepSession } from "./return-step";

const done = (text: string) => ({ text, done: true });
const todo = (text: string) => ({ text, done: false });
/** Protocolo sintético de 3 fases: maxPain 2; la fase 2 pide 3 sesiones sin dolor. */
const proto = (over: Partial<ProtocolPhases[number]>[] = []): ProtocolPhases => [
  { name: "A", maxPain: 2, criteria: [done("uno")], advanceAfter: 2, ...over[0] },
  { name: "B", maxPain: 2, criteria: [done("dos")], advanceAfter: 3, ...over[1] },
  { name: "C", maxPain: 1, criteria: [done("tres")], ...over[2] },
];
const s = (...pains: Array<number | null>): StepSession[] => pains.map((pain, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, pain }));

describe("returnStep", () => {
  it("sube tras N sesiones sin dolor por encima de maxPain", () => {
    const r = returnStep(proto(), 0, { sessions: s(0, 2) });
    expect(r).toMatchObject({ kind: "advance", from: 0, to: 1 });
  });
  it("con dolor por encima en la última sesión: repetir (no baja a la primera)", () => {
    const r = returnStep(proto(), 1, { sessions: s(0, 0, 5) });
    expect(r).toMatchObject({ kind: "repeat", from: 1, to: 1 });
    expect(r.reason).toContain("5");
  });
  it("dos por encima seguidas (o última + dolor de hoy): bajar; en la primera fase solo repetir", () => {
    expect(returnStep(proto(), 1, { sessions: s(0, 4, 5) })).toMatchObject({ kind: "step-down", from: 1, to: 0 });
    expect(returnStep(proto(), 1, { sessions: s(0, 0, 5), painNow: 6 })).toMatchObject({ kind: "step-down", to: 0 });
    expect(returnStep(proto(), 0, { sessions: s(4, 5) })).toMatchObject({ kind: "repeat", from: 0, to: 0 });
  });
  it("el dolor de hoy por encima impide subir aunque las sesiones estén limpias", () => {
    expect(returnStep(proto(), 0, { sessions: s(0, 0), painNow: 4 }).kind).toBe("repeat");
  });
  it("un criterio sin marcar → «bloqueado: falta X»", () => {
    const p = proto([{ criteria: [done("uno"), todo("Trote 10 min")] }]);
    const r = returnStep(p, 0, { sessions: s(0, 0) });
    expect(r.kind).toBe("blocked");
    expect(r.reason).toBe("bloqueado: falta Trote 10 min");
    expect(r.missing).toEqual(["Trote 10 min"]);
  });
  it("faltan sesiones: lo dice con cuántas llevas; el dolor reinicia la cuenta", () => {
    const r = returnStep(proto(), 1, { sessions: s(0, 0) });
    expect(r.kind).toBe("blocked");
    expect(r.reason).toContain("1 sesión sin dolor por encima de 2 (llevas 2 de 3)");
    // 0, 0, 3 (por encima), 0: la cuenta solo parte de la última por encima → 1; y la última sesión limpia no es «por encima»
    const r2 = returnStep(proto(), 1, { sessions: s(0, 0, 3, 0) });
    expect(r2.reason).toContain("llevas 1 de 3");
  });
  it("criterios y sesiones a la vez: ambos faltan en el motivo", () => {
    const p = proto([{ criteria: [todo("uno")] }]);
    expect(returnStep(p, 0, { sessions: s(0) }).reason).toBe("bloqueado: falta uno; 1 sesión sin dolor por encima de 2 (llevas 1 de 2)");
  });
  it("una sesión sin dato de dolor ni cuenta ni corta la racha", () => {
    expect(returnStep(proto(), 0, { sessions: s(0, null, 1) }).kind).toBe("advance");
    expect(returnStep(proto(), 0, { sessions: s(null, null) }).kind).toBe("blocked");
  });
  it("sin advanceAfter solo mandan los criterios (nunca se inventa N)", () => {
    expect(returnStep(proto(), 2, { sessions: [] }).kind).toBe("repeat"); // última fase
    const p = proto([{ advanceAfter: null }]);
    expect(returnStep(p, 0, { sessions: [] })).toMatchObject({ kind: "advance", to: 1 });
  });
  it("última fase cumplida: no hay a dónde subir", () => {
    const r = returnStep(proto(), 2, { sessions: s(0, 0, 0) });
    expect(r.kind).toBe("repeat");
    expect(r.reason).toContain("última fase");
  });
  it("`current` fuera de rango se acota; las sesiones desordenadas se ordenan por fecha", () => {
    expect(returnStep(proto(), 99, { sessions: [] }).from).toBe(2);
    expect(returnStep(proto(), -3, { sessions: s(0, 0) }).from).toBe(0);
    const shuffled: StepSession[] = [{ date: "2026-12-03", pain: 5 }, { date: "2026-12-01", pain: 0 }, { date: "2026-12-02", pain: 0 }];
    expect(returnStep(proto(), 0, { sessions: shuffled }).kind).toBe("repeat");
  });
  it("no muta nada: el mismo historial da la misma propuesta", () => {
    const p = proto();
    const before = JSON.stringify(p);
    expect(returnStep(p, 0, { sessions: s(0, 0) })).toEqual(returnStep(p, 0, { sessions: s(0, 0) }));
    expect(JSON.stringify(p)).toBe(before);
  });
});

describe("fases: retrocompatibilidad y plantilla", () => {
  it("el JSON antiguo (sin campos nuevos) sigue valiendo y se evalúa", () => {
    const old = [{ name: "1", maxPain: 2, criteria: [{ text: "x", done: true }] }, { name: "2", maxPain: 1, criteria: [] }];
    const parsed = protocolPhasesSchema.parse(old);
    expect(returnStep(parsed, 0, { sessions: [] }).kind).toBe("advance");
    expect(protocolCapRules(parsed[0])).toEqual([]);
  });
  it("rechaza topes imposibles", () => {
    const bad = [{ name: "1", maxPain: 2, criteria: [], throwCap: { session: 0 } }];
    expect(protocolPhasesSchema.safeParse(bad).success).toBe(false);
    expect(protocolPhasesSchema.safeParse([{ name: "1", maxPain: 2, criteria: [], advanceAfter: 0 }]).success).toBe(false);
  });
  it("la plantilla genérica no trae cifras de carga", () => {
    for (const throwing of [true, false]) {
      for (const ph of defaultProtocol(throwing)) {
        expect(ph.throwCap ?? null).toBeNull();
        expect(ph.intensityMax ?? null).toBeNull();
        expect(ph.advanceAfter ?? null).toBeNull();
        expect(ph.since ?? null).toBeNull();
      }
    }
  });
  it("los topes de la fase salen como reglas de tope con claves propias", () => {
    const caps = protocolCapRules({ name: "B", throwCap: { session: 8, week: 20 } });
    expect(caps.map((c) => [c.key, c.kind, c.params.max])).toEqual([["return-cap-session", "throw-cap-session", 8], ["return-cap-week", "throw-cap-week", 20]]);
    expect(protocolCapRules({ name: "B", throwCap: { week: 20 } })).toHaveLength(1);
  });
  it("clampPhase", () => {
    expect(clampPhase(proto(), 7)).toBe(2);
    expect(clampPhase(proto(), -1)).toBe(0);
  });
});
