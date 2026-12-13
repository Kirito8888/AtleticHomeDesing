import { describe, expect, it } from "vitest";

import { evaluateRules } from "@/lib/rules/engine";
import { parseRule, RULE_KINDS } from "@/lib/rules/catalog";

import {
  COMPETITION_ATTEMPTS,
  countThrows,
  type CountedSession,
  madridWeekOf,
  readThrowConfig,
  THROW_KINDS,
  throwCapHits,
  throwCountConfigSchema,
  throwWeeksBreakdown,
  type ThrowKind,
} from "./throw-count";

const att = (n: number, kind?: ThrowKind | null, implementWeightG?: number | null) => Array.from({ length: n }, () => ({ kind, implementWeightG }));
const sess = (o: Partial<Parameters<typeof countThrows>[0]> = {}) => ({ isCompetition: false, implementWeightG: 800, attempts: [], ...o });

describe("countThrows · datos antiguos (sin tipo ni configuración) = lo de siempre", () => {
  it("cuenta cada intento", () => {
    const c = countThrows(sess({ attempts: att(12) }), null);
    expect(c).toMatchObject({ total: 12, all: 12, configured: false });
    expect(c.byKind.FULL).toBe(12);
    expect(c.byWeight).toEqual([{ weightG: 800, count: 12 }]);
  });
  it("competición sin intentos = 6; entrenamiento sin intentos = 0", () => {
    expect(countThrows(sess({ isCompetition: true }), null).total).toBe(COMPETITION_ATTEMPTS);
    expect(countThrows(sess({ isCompetition: true }), null).byKind.FULL).toBe(6);
    expect(countThrows(sess(), null).total).toBe(0);
  });
  it("competición con intentos = sus intentos (no 6)", () => {
    expect(countThrows(sess({ isCompetition: true, attempts: att(4) }), null).total).toBe(4);
  });
  it("sin peso de sesión ni de intento: peso null", () => {
    expect(countThrows(sess({ implementWeightG: null, attempts: att(2) }), null).byWeight).toEqual([{ weightG: null, count: 2 }]);
  });
});

describe("countThrows · tipos, recuento rápido y peso por intento", () => {
  const mixed = sess({ attempts: [...att(5, "WARMUP"), ...att(4, "APPROACH"), ...att(6, "FULL"), ...att(2, null)], quickCounts: { STANDING: 3, DRILL: 0 } });

  it("desglose por tipo (null = completo) y recuento rápido sumado", () => {
    const c = countThrows(mixed, null);
    expect(c.byKind).toEqual({ FULL: 8, APPROACH: 4, STANDING: 3, WARMUP: 5, DRILL: 0 });
    expect(c.all).toBe(20);
    expect(c.total).toBe(20); // sin configurar, todo cuenta
  });
  it("con configuración solo suman los tipos marcados; `all` no cambia", () => {
    const c = countThrows(mixed, { kinds: ["FULL", "APPROACH", "STANDING"] });
    expect(c).toMatchObject({ total: 15, all: 20, configured: true });
    expect(countThrows(mixed, { kinds: ["WARMUP"] }).total).toBe(5);
  });
  it("cada tipo por separado y todos juntos", () => {
    for (const k of THROW_KINDS) expect(countThrows(mixed, { kinds: [k] }).total).toBe(countThrows(mixed, null).byKind[k]);
    expect(countThrows(mixed, { kinds: [...THROW_KINDS] }).total).toBe(20);
  });
  it("solo recuento rápido (sin intentos) también cuenta y anula el 6 de la competición", () => {
    const c = countThrows(sess({ isCompetition: true, quickCounts: { FULL: 2 } }), null);
    expect(c.total).toBe(2);
  });
  it("un recuento rápido inválido se ignora entero", () => {
    expect(countThrows(sess({ quickCounts: { FULL: -1 } }), null).total).toBe(0);
    expect(countThrows(sess({ quickCounts: { FOO: 3 } }), null).total).toBe(0);
    expect(countThrows(sess({ quickCounts: "x" }), null).total).toBe(0);
    expect(countThrows(sess({ quickCounts: null }), null).total).toBe(0);
  });
  it("peso por intento: si falta, el de la sesión; desglose por peso", () => {
    const c = countThrows(sess({ attempts: [...att(3, "FULL", 600), ...att(2, "FULL")], quickCounts: { WARMUP: 4 } }), null);
    expect(c.byWeight.sort((a, b) => (a.weightG ?? 0) - (b.weightG ?? 0))).toEqual([
      { weightG: 600, count: 3 },
      { weightG: 800, count: 6 },
    ]);
  });
  it("pesos excluidos no cuentan; un peso desconocido nunca se excluye", () => {
    const s = sess({ implementWeightG: null, attempts: [...att(3, "FULL", 2000), ...att(2, "FULL", 800), ...att(1, "FULL")] });
    expect(countThrows(s, { kinds: ["FULL"], excludeWeightsG: [2000] })).toMatchObject({ total: 3, all: 6 });
  });
  it("tipo y peso a la vez", () => {
    const s = sess({ attempts: [...att(2, "WARMUP", 2000), ...att(3, "FULL", 2000), ...att(4, "FULL")] });
    expect(countThrows(s, { kinds: ["FULL"], excludeWeightsG: [2000] }).total).toBe(4);
  });
});

describe("configuración (Puerta 0.7: sin valor de partida)", () => {
  it("null o inválida = sin configurar", () => {
    expect(readThrowConfig(null)).toBeNull();
    expect(readThrowConfig(undefined)).toBeNull();
    expect(readThrowConfig({ kinds: [] })).toBeNull();
    expect(readThrowConfig({ kinds: ["NOPE"] })).toBeNull();
    expect(readThrowConfig({ kinds: ["FULL"], extra: 1 })).toBeNull();
    expect(readThrowConfig({ kinds: ["FULL"] })).toEqual({ kinds: ["FULL"] });
  });
  it("el esquema no trae valor por defecto", () => {
    expect(throwCountConfigSchema.safeParse({}).success).toBe(false);
  });
  it("los tipos de regla de tope no traen número ni valen vacíos", () => {
    for (const k of ["throw-cap-session", "throw-cap-week"] as const) {
      expect(RULE_KINDS[k].params.safeParse({}).success).toBe(false);
      expect(parseRule({ key: k, kind: k, params: { max: 0 } })).toBeNull();
      expect(parseRule({ key: k, kind: k, params: { max: 1.5 } })).toBeNull();
      expect(parseRule({ key: k, kind: k, params: { max: 30 } })).not.toBeNull();
    }
  });
});

describe("semana lunes-domingo con el día de Europe/Madrid (cambio de hora)", () => {
  it("días de calendario", () => {
    expect(madridWeekOf("2026-10-25")).toBe("2026-10-19"); // domingo del cambio de octubre
    expect(madridWeekOf("2026-10-26")).toBe("2026-10-26");
    expect(madridWeekOf("2027-03-28")).toBe("2027-03-22"); // domingo del cambio de marzo
    expect(madridWeekOf("2027-03-29")).toBe("2027-03-29");
  });
  it("octubre: 23:30 UTC del domingo ya es lunes en Madrid (UTC+1)", () => {
    expect(madridWeekOf(new Date("2026-10-25T22:59:00Z"))).toBe("2026-10-19"); // 23:59 domingo
    expect(madridWeekOf(new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26"); // 00:00 lunes
    expect(madridWeekOf(new Date("2026-10-25T00:30:00Z"))).toBe("2026-10-19"); // 02:30 CEST, antes del cambio
  });
  it("marzo: 22:00 UTC del domingo ya es lunes en Madrid (UTC+2)", () => {
    expect(madridWeekOf(new Date("2027-03-28T21:59:00Z"))).toBe("2027-03-22");
    expect(madridWeekOf(new Date("2027-03-28T22:00:00Z"))).toBe("2027-03-29");
    expect(madridWeekOf(new Date("2027-03-28T01:30:00Z"))).toBe("2027-03-22"); // 03:30 CEST, recién cambiada
  });
  it("las semanas del desglose no se desplazan en el cambio de hora", () => {
    const c = countThrows(sess({ attempts: att(10) }), null);
    const d = countThrows(sess({ attempts: att(3) }), null);
    const weeks = throwWeeksBreakdown(
      [
        { date: "2026-10-25", count: c },
        { date: "2026-10-26", count: d },
      ],
      "2026-10-27",
      2,
    );
    expect(weeks.map((w) => [w.week, w.throws])).toEqual([
      ["2026-10-19", 10],
      ["2026-10-26", 3],
    ]);
    const m = throwWeeksBreakdown(
      [
        { date: "2027-03-28", count: c },
        { date: "2027-03-29", count: d },
      ],
      "2027-03-29",
      2,
    );
    expect(m.map((w) => [w.week, w.throws])).toEqual([
      ["2027-03-22", 10],
      ["2027-03-29", 3],
    ]);
  });
});

describe("desglose semanal y topes", () => {
  const cfg = { kinds: ["FULL", "APPROACH"] as ThrowKind[] };
  const mk = (id: string, date: string, s: Parameters<typeof countThrows>[0], config: typeof cfg | null = cfg): CountedSession => ({ id, date, count: countThrows(s, config) });

  it("desglose por tipo con 0 en semanas vacías", () => {
    const w = throwWeeksBreakdown([mk("a", "2026-12-07", sess({ attempts: [...att(5, "WARMUP"), ...att(6, "FULL")] }))], "2026-12-09", 2);
    expect(w[0]).toMatchObject({ week: "2026-11-30", throws: 0 });
    expect(w[1].throws).toBe(6);
    expect(w[1].byKind).toMatchObject({ WARMUP: 5, FULL: 6 });
  });

  it("sin configurar no hay topes (Puerta 0.7)", () => {
    const sessions = [mk("a", "2026-12-07", sess({ attempts: att(50) }), null)];
    expect(throwCapHits(sessions, [{ key: "s", kind: "throw-cap-session", params: { max: 10 }, message: null }], false)).toEqual([]);
  });

  it("por sesión: sale en la sesión que lo supera", () => {
    const sessions = [mk("a", "2026-12-07", sess({ attempts: att(10) })), mk("b", "2026-12-08", sess({ attempts: att(11) }))];
    const hits = throwCapHits(sessions, [{ key: "s", kind: "throw-cap-session", params: { max: 10 }, message: "pauta" }], true);
    expect(hits).toEqual([{ key: "s", kind: "throw-cap-session", max: 10, value: 11, date: "2026-12-08", sessionId: "b", message: "pauta" }]);
  });

  it("semanal: desde la sesión con la que el acumulado pasa, y la semana siguiente empieza de cero", () => {
    const sessions = [
      mk("a", "2026-12-07", sess({ attempts: att(10) })),
      mk("b", "2026-12-09", sess({ attempts: [...att(8), ...att(30, "WARMUP")] })),
      mk("c", "2026-12-11", sess({ attempts: att(5) })),
      mk("d", "2026-12-14", sess({ attempts: att(15) })),
    ];
    const hits = throwCapHits(sessions, [{ key: "w", kind: "throw-cap-week", params: { max: 20 }, message: null }], true);
    expect(hits.map((h) => [h.sessionId, h.value])).toEqual([["c", 23]]);
  });

  it("evaluateRules: los topes de AT3 avisan solo con «qué cuenta» configurado", () => {
    const rules = [parseRule({ key: "tope-sesion", kind: "throw-cap-session", params: { max: 10 } })!, parseRule({ key: "tope-semana", kind: "throw-cap-week", params: { max: 15 } })!];
    const count = countThrows(sess({ attempts: [...att(12), ...att(20, "WARMUP")] }), cfg);
    const throws = [{ id: "x", date: "2026-12-09", throws: count.total, count, videoTotal: null, videoElbowOk: null, videoHeadOk: null }];
    expect(evaluateRules({ today: "2026-12-10", rules, checks: [], throws })).toEqual([]);
    const a = evaluateRules({ today: "2026-12-10", rules, checks: [], throws, throwConfigured: true });
    expect(a.map((x) => x.id)).toEqual(["tope-sesion"]);
    expect(a[0].publicTitle).not.toMatch(/\d/);
    const more = countThrows(sess({ attempts: att(6) }), cfg);
    const b = evaluateRules({ today: "2026-12-10", rules, checks: [], throws: [...throws, { id: "y", date: "2026-12-10", throws: 6, count: more, videoTotal: null, videoElbowOk: null, videoHeadOk: null }], throwConfigured: true });
    expect(b.map((x) => x.id).sort()).toEqual(["tope-semana", "tope-sesion"]);
    expect(b.find((x) => x.id === "tope-semana")!.title).toContain("18");
  });
});
