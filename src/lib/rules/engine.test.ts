import { describe, expect, it } from "vitest";

import { type ActiveRule, parseRule } from "./catalog";
import { type DayCheck, evaluateRules, staffAlerts, throwCap, type ThrowSession, type TrackLoad, weekOf, weeklyThrows } from "./engine";

// Datos y umbrales inventados (sintéticos): nada aquí es de nadie. v3.7 AT1a: los avisos salen solo de reglas sembradas.
const rule = (key: string, kind: string, params: unknown, message: string | null = null): ActiveRule => {
  const r = parseRule({ key, kind, params, message });
  if (!r) throw new Error(`regla sintética no válida: ${key}`);
  return r;
};
const ALL: ActiveRule[] = [
  rule("zona-a", "pain-check", { field: "squeezePain", max: 3, repeat: true }),
  rule("zona-b", "pain-check", { field: "heelPain", max: 3, repeat: false }),
  rule("sintoma-a", "symptom-check", { field: "elbowSymptoms" }),
  rule("feeling", "feeling-pain", { max: 4 }),
  rule("weight-up", "weight-gain", { kg: 0.5 }),
  rule("weight-block", "weight-change", { kg: 1 }),
  rule("weight-min", "weight-min", { kg: 70 }),
  rule("fat", "fat-change", { pts: 3 }),
  rule("hrv", "hrv-drop", { pct: 3 }),
  rule("throw-cap", "throw-cap", { ratio: 1.3 }),
  rule("throw-gap", "throw-gap", { hours: 48 }),
  rule("fast-cap", "sprint-cap", { ratio: 1.3 }),
  rule("jump-cap", "jump-cap", { ratio: 1.3 }),
  rule("km-ramp", "km-ramp", { pct: 10, minKm: 5 }),
  rule("monotony", "monotony", { max: 2 }),
  rule("sleep-debt", "sleep-debt", { targetH: 8, maxH: 5 }),
  rule("video-e", "video-check", { focus: "elbow", pct: 50 }),
  rule("video-h", "video-check", { focus: "head", pct: 50 }),
];
const rules = ALL;
const c = (date: string, v: Partial<DayCheck>): DayCheck => ({ date, squeezePain: null, heelPain: null, jumpCm: null, elbowSymptoms: null, bodyWeightKg: null, bodyFatPct: null, hrvRmssdMs: null, ...v });
const t = (date: string, throws: number, video?: [number, number, number]): ThrowSession => ({ date, throws, videoTotal: video?.[0] ?? null, videoElbowOk: video?.[1] ?? null, videoHeadOk: video?.[2] ?? null });
const ids = (a: ReturnType<typeof evaluateRules>) => a.map((x) => x.id).sort();
const TODAY = "2026-11-11"; // miércoles

describe("motor de reglas", () => {
  it("semanas ISO y conteo de lanzamientos con semanas vacías", () => {
    expect(weekOf("2026-11-11")).toBe("2026-11-09");
    expect(weekOf("2026-11-15")).toBe("2026-11-09");
    expect(weeklyThrows([t("2026-11-10", 10), t("2026-10-27", 20)], TODAY, 3)).toEqual([
      { week: "2026-10-26", throws: 20 },
      { week: "2026-11-02", throws: 0 },
      { week: "2026-11-09", throws: 10 },
    ]);
    expect(throwCap([{ throws: 10 }, { throws: 20 }, { throws: 20 }, { throws: 30 }, { throws: 0 }], 1.3)).toBe(26);
  });

  it("sin datos no hay avisos", () => {
    expect(evaluateRules({ today: TODAY, rules, checks: [], throws: [] })).toEqual([]);
  });

  it("squeeze, dos controles seguidos, talón y codo", () => {
    const a = evaluateRules({
      today: TODAY,
      rules,
      checks: [c("2026-11-02", { squeezePain: 4 }), c("2026-11-09", { squeezePain: 5, heelPain: 4 }), c("2026-11-10", { elbowSymptoms: true })],
      throws: [],
    });
    expect(ids(a)).toEqual(["sintoma-a", "zona-a", "zona-a-2", "zona-b"]);
    expect(evaluateRules({ today: TODAY, rules, checks: [c("2026-11-09", { squeezePain: 3 })], throws: [] })).toEqual([]); // = umbral: no avisa
    expect(evaluateRules({ today: TODAY, rules, checks: [c("2026-10-30", { squeezePain: 6 })], throws: [] })).toEqual([]); // hace más de 7 días
  });

  it("peso: dos semanas subiendo, cambio en el mes y mínimo personal", () => {
    const checks = [
      c("2026-10-12", { bodyWeightKg: 72 }),
      c("2026-10-19", { bodyWeightKg: 72 }),
      c("2026-10-26", { bodyWeightKg: 72 }),
      c("2026-11-02", { bodyWeightKg: 72.6 }),
      c("2026-11-09", { bodyWeightKg: 73.2 }),
    ];
    expect(ids(evaluateRules({ today: TODAY, rules, checks, throws: [] }))).toEqual(["weight-block", "weight-up"]);
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [c("2026-11-02", { bodyWeightKg: 70.2 }), c("2026-11-09", { bodyWeightKg: 69.5 })], throws: [] }))).toEqual(["weight-min"]);
  });

  describe("VFC (solo semanas marcadas, ≥ 3 mañanas)", () => {
    const hrv = (week: string, v: number, n = 3) => Array.from({ length: n }, (_, i) => c(new Date(Date.parse(`${week}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10), { hrvRmssdMs: v }));
    const base = [...hrv("2026-10-26", 100), ...hrv("2026-11-02", 100)];
    const now = hrv("2026-11-09", 90); // −10 % frente a la base
    const marked = ["2026-11-09"];

    it("semana marcada: caída conocida → nota; con salto más bajo → aviso, y explica los valores", () => {
      const info = evaluateRules({ today: TODAY, rules, checks: [...base, ...now], throws: [], hrvWeeks: marked });
      expect(ids(info)).toEqual(["hrv-info"]);
      expect(info[0].title).toBe("VFC −10 % esta semana");
      expect(info[0].message).toContain("Media de 3 mañanas: 90 ms frente a 100 ms de base (2 semanas con ≥3 mañanas); umbral 3 %.");
      const jumps = [c("2026-11-02", { jumpCm: 30 }), c("2026-11-09", { jumpCm: 28 })];
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...base, ...now, ...jumps], throws: [], hrvWeeks: marked }))).toEqual(["hrv"]);
    });

    it("la misma caída en una semana sin marcar (o sin ninguna marcada) no avisa", () => {
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...base, ...now], throws: [] }))).toEqual([]);
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...base, ...now], throws: [], hrvWeeks: ["2026-11-02"] }))).toEqual([]);
    });

    it("semana marcada con solo 2 mañanas → nada; caída bajo el umbral → nada", () => {
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...base, ...hrv("2026-11-09", 90, 2)], throws: [], hrvWeeks: marked }))).toEqual([]);
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...base, ...hrv("2026-11-09", 98)], throws: [], hrvWeeks: marked }))).toEqual([]);
    });

    it("una sola semana previa basta como base", () => {
      expect(ids(evaluateRules({ today: TODAY, rules, checks: [...hrv("2026-11-02", 100), ...now], throws: [], hrvWeeks: marked }))).toEqual(["hrv-info"]);
    });
  });

  it("lanzamientos: tope, 48 h y vuelta tras parar", () => {
    const hist = [t("2026-10-13", 20), t("2026-10-20", 20), t("2026-10-27", 20), t("2026-11-03", 20)];
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [], throws: [...hist, t("2026-11-09", 30)] }))).toEqual(["throw-cap"]); // 30 > 26
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [], throws: [...hist, t("2026-11-09", 10), t("2026-11-10", 5)] }))).toEqual(["throw-gap"]);
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [], throws: [t("2026-10-13", 20), t("2026-10-20", 20)] }))).toEqual(["throw-cap-return"]);
  });

  it("sensaciones: dolor por encima del umbral en los últimos 3 días, la peor por zona", () => {
    const f = (date: string, area: string, pain: number) => ({ date, area, label: area === "KNEE" ? "Rodilla" : "Codo", pain });
    const a = evaluateRules({ today: TODAY, rules, checks: [], throws: [], feelings: [f("2026-11-10", "KNEE", 5), f("2026-11-11", "KNEE", 6), f("2026-11-11", "ELBOW", 4), f("2026-11-07", "ELBOW", 9)] });
    expect(a.map((x) => x.title)).toEqual(["Molestia en rodilla (6/10)"]);
  });

  it("deuda de sueño, monotonía y vuelta tras lesión", () => {
    const nights = ["2026-11-09", "2026-11-10", "2026-11-11"].map((d) => c(d, { sleepHours: 6 }));
    expect(ids(evaluateRules({ today: TODAY, rules, checks: nights, throws: [] }))).toEqual(["sleep-debt"]);
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [], throws: [], loads: [300, 320, 310, 300, 330, 310, 300] }))).toEqual(["monotony"]);
    const back = [t("2026-10-13", 20), t("2026-10-20", 20)];
    expect(ids(evaluateRules({ today: TODAY, rules, checks: [], throws: back, returnProtocol: { phase: "3 · Carrera e impacto" } }))).toEqual(["return"]);
  });

  it("vídeo contado: dos semanas por debajo del mínimo", () => {
    const a = evaluateRules({ today: TODAY, rules, checks: [], throws: [t("2026-11-04", 8, [8, 3, 6]), t("2026-11-11", 8, [8, 2, 7])] });
    expect(ids(a)).toEqual(["video-e"]);
  });
});

describe("reglas configurables (v3.7 AT1a)", () => {
  const checks = [c("2026-11-09", { squeezePain: 9, elbowSymptoms: true, sleepHours: 4 }), c("2026-11-10", { sleepHours: 4 }), c("2026-11-11", { sleepHours: 4 })];
  const throws = [t("2026-10-13", 20), t("2026-10-20", 20), t("2026-10-27", 20), t("2026-11-03", 20), t("2026-11-09", 60), t("2026-11-10", 5)];

  it("sin reglas no hay ningún aviso, aunque los datos los dispararían todos", () => {
    expect(evaluateRules({ today: TODAY, rules: [], checks, throws, loads: [300, 320, 310, 300, 330, 310, 300] })).toEqual([]);
  });

  it("solo evalúa las reglas que recibe (una regla desactivada no llega al motor)", () => {
    expect(ids(evaluateRules({ today: TODAY, rules: [rule("zona-a", "pain-check", { field: "squeezePain", max: 5, repeat: false })], checks, throws }))).toEqual(["zona-a"]);
  });

  it("el mensaje propio sustituye al genérico y el texto genérico no lleva pautas con cifras", () => {
    const [own] = evaluateRules({ today: TODAY, rules: [rule("zona-a", "pain-check", { field: "squeezePain", max: 5, repeat: false, label: "Zona A" }, "Mi pauta sintética")], checks, throws: [] });
    expect(own).toMatchObject({ id: "zona-a", title: "Zona A 9/10", message: "Mi pauta sintética", scope: "pain", kind: "pain-check" });
    for (const a of evaluateRules({ today: TODAY, rules: ALL, checks, throws })) if (a.scope === "pain") expect(a.message).not.toMatch(/\d/);
  });

  it("cada tipo admite varias reglas (dos controles de dolor con umbrales distintos)", () => {
    const two = [rule("a", "pain-check", { field: "squeezePain", max: 8, repeat: false }), rule("b", "pain-check", { field: "squeezePain", max: 9, repeat: false })];
    expect(ids(evaluateRules({ today: TODAY, rules: two, checks, throws: [] }))).toEqual(["a"]);
  });

  it("la entrenadora ve el título sin umbral, nunca el mensaje; dolor solo con RECOVERY + COACH_RECOVERY", () => {
    const all = evaluateRules({ today: TODAY, rules: ALL, checks, throws });
    const full = staffAlerts(all, { recovery: true, recoveryConsent: true, load: true });
    expect(full.map((a) => a.id).sort()).toEqual(ids(all));
    expect(full.every((a) => a.message === "")).toBe(true);
    const cap = full.find((a) => a.id === "throw-cap")!;
    expect(cap.title).toBe("Lanzamientos por encima del tope semanal");
    expect(JSON.stringify(full)).not.toMatch(/tope \d|menos de 48 h|\d+\/10/);
    const noConsent = staffAlerts(all, { recovery: true, recoveryConsent: false, load: true });
    expect(noConsent.some((a) => a.scope === "pain")).toBe(false);
    expect(noConsent.some((a) => a.id === "sleep-debt")).toBe(true);
    expect(staffAlerts(all, { recovery: false, recoveryConsent: true, load: true }).every((a) => a.scope === "load")).toBe(true);
    expect(staffAlerts(all, { recovery: true, recoveryConsent: true, load: false }).some((a) => a.scope === "load")).toBe(false);
  });
});

describe("reglas por familia de prueba (v2.2)", () => {
  const L = (date: string, v: Partial<TrackLoad>): TrackLoad => ({ date, fastM: 0, runKm: 0, jumps: 0, ...v });
  const MONDAYS = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"];
  const hist = (key: keyof TrackLoad, vals: number[]) => vals.map((v, i) => L(MONDAYS[i], { [key]: v }));
  const run = (family: "sprint" | "jumps" | "endurance" | "throws" | "combined", trackLoads: TrackLoad[]) => ids(evaluateRules({ today: TODAY, rules, checks: [], throws: [], family, trackLoads }));

  it("velocidad: avisa si los metros de series pasan del tope y no si caben", () => {
    const base = hist("fastM", [600, 600, 600, 600]); // 12/10, 19/10, 26/10, 2/11
    expect(run("sprint", [...base, L("2026-11-10", { fastM: 900 })])).toEqual(["fast-cap"]);
    expect(run("sprint", [...base, L("2026-11-10", { fastM: 700 })])).toEqual([]);
  });
  it("saltos: tope semanal de saltos con umbral propio", () => {
    const base = hist("jumps", [20, 20, 20, 20]);
    expect(run("jumps", [...base, L("2026-11-10", { jumps: 30 })])).toEqual(["jump-cap"]);
  });
  describe("combinadas (v2.4): series y saltos a la vez", () => {
    const base = MONDAYS.map((d) => L(d, { fastM: 600, jumps: 20 }));
    const week = (fastM: number, jumps: number, extra: Partial<TrackLoad> = {}) => [...base, L("2026-11-10", { fastM, jumps, ...extra })];
    it("dispara los dos topes si se superan los dos", () => {
      expect(run("combined", week(900, 30))).toEqual(["fast-cap", "jump-cap"]);
    });
    it("dispara solo el tope que se supera", () => {
      expect(run("combined", week(900, 22))).toEqual(["fast-cap"]);
      expect(run("combined", week(700, 30))).toEqual(["jump-cap"]);
    });
    it("ninguno si caben, y no recibe la rampa de km", () => {
      expect(run("combined", week(700, 22))).toEqual([]);
      expect(run("combined", [L("2026-11-03", { runKm: 30 }), L("2026-11-10", { runKm: 60 })])).toEqual([]);
    });
    it("regresión: sprint y saltos siguen con su único tope", () => {
      expect(run("sprint", week(900, 30))).toEqual(["fast-cap"]);
      expect(run("jumps", week(900, 30))).toEqual(["jump-cap"]);
    });
  });
  it("fondo: subida de km frente a la semana pasada, con mínimo de km", () => {
    expect(run("endurance", [L("2026-11-03", { runKm: 30 }), L("2026-11-10", { runKm: 36 })])).toEqual(["km-ramp"]);
    expect(run("endurance", [L("2026-11-03", { runKm: 30 }), L("2026-11-10", { runKm: 32 })])).toEqual([]);
    expect(run("endurance", [L("2026-11-03", { runKm: 3 }), L("2026-11-10", { runKm: 9 })])).toEqual([]);
  });
  it("regresión: lanzamientos no recibe reglas de pista aunque haya carga", () => {
    expect(run("throws", [L("2026-11-10", { fastM: 5000, jumps: 99, runKm: 80 })])).toEqual([]);
  });
});

describe("AT2 · topes de la fase de vuelta tras lesión", () => {
  const cnt = (n: number) => ({ total: n, all: n, byKind: { FULL: n, APPROACH: 0, STANDING: 0, WARMUP: 0, DRILL: 0 } }) as never;
  const ts = (id: string, date: string, n: number, order = 0): ThrowSession => ({ ...t(date, n), id, order, count: cnt(n) });
  const caps = [{ key: "return-cap-session", kind: "throw-cap-session" as const, params: { max: 6 }, message: null }, { key: "return-cap-week", kind: "throw-cap-week" as const, params: { max: 10 }, message: null }];
  const base = { today: TODAY, checks: [] as DayCheck[] };
  it("se evalúan aunque «qué cuenta» no esté configurado y llevan ámbito de dolor (art. 9)", () => {
    const a = evaluateRules({ ...base, rules: [], throws: [ts("a", "2026-11-09", 8)], returnProtocol: { phase: "B", caps }, throwConfigured: false });
    expect(ids(a)).toEqual(["return", "return-cap-session"]); // 8 > 6 por sesión; 8 < 10 en la semana
    expect(a.every((x) => x.scope === "pain")).toBe(true);
    // sin consentimiento de recuperación la entrenadora no ve nada de esto
    expect(staffAlerts(a, { recovery: true, recoveryConsent: false, load: true })).toEqual([]);
    expect(staffAlerts(a, { recovery: true, recoveryConsent: true, load: true }).every((x) => x.message === "")).toBe(true);
  });
  it("sin tope definido en la fase, mandan los de AT3; con tope de fase, sustituyen al del mismo tipo", () => {
    const at3 = [rule("cap-s", "throw-cap-session", { max: 100 }), rule("cap-w", "throw-cap-week", { max: 100 })];
    const day = [ts("a", "2026-11-09", 8)];
    // AT3 solo (sin protocolo): 8 < 100 → nada
    expect(evaluateRules({ ...base, rules: at3, throws: day, throwConfigured: true })).toEqual([]);
    // protocolo con tope por sesión 6: sustituye al de AT3 (100) y salta; el semanal de AT3 sigue
    const a = evaluateRules({ ...base, rules: at3, throws: day, throwConfigured: true, returnProtocol: { phase: "B", caps: [caps[0]] } });
    expect(ids(a)).toEqual(["return", "return-cap-session"]);
  });
  it("sin caps (fase antigua) el aviso `return` no cambia", () => {
    const a = evaluateRules({ ...base, rules: [], throws: [ts("a", "2026-11-09", 50)], returnProtocol: { phase: "B" } });
    expect(ids(a)).toEqual(["return"]);
  });
});

// v3.8 AT5 · zonas y síntomas propios del control de la mañana (ids y nombres sintéticos)
describe("reglas sobre el control de la mañana", () => {
  const names = { zoneNames: { z1: "Zona A (izq.)", z2: "Zona B" }, symptomNames: { s1: "Síntoma A" } };
  const zr = [rule("za", "zone-pain", { zone: "z1", max: 3, repeat: false }), rule("zb", "zone-pain", { zone: "z2", max: 3, repeat: true }), rule("sa", "zone-symptom", { symptom: "s1" })];

  it("avisa con el dato de la zona por encima del umbral (y no si es = umbral)", () => {
    const a = evaluateRules({ today: TODAY, rules: zr, checks: [c("2026-11-11", { zones: { z1: 5, z2: 3 } })], throws: [], ...names });
    expect(ids(a)).toEqual(["za"]);
    expect(a[0]).toMatchObject({ title: "Zona A (izq.) 5/10", publicTitle: "Zona A (izq.): dolor por encima del umbral", scope: "pain", kind: "zone-pain" });
  });

  it("con `repeat`, solo si el control anterior de la zona también pasa del umbral", () => {
    const one = evaluateRules({ today: TODAY, rules: zr, checks: [c("2026-11-10", { zones: { z2: 2 } }), c("2026-11-11", { zones: { z2: 6 } })], throws: [], ...names });
    expect(ids(one)).toEqual([]);
    const two = evaluateRules({ today: TODAY, rules: zr, checks: [c("2026-11-10", { zones: { z2: 4 } }), c("2026-11-11", { zones: { z2: 6 } })], throws: [], ...names });
    expect(ids(two)).toEqual(["zb"]);
  });

  it("síntoma propio en los últimos 3 días; zona borrada (sin nombre) no se evalúa", () => {
    const a = evaluateRules({ today: TODAY, rules: zr, checks: [c("2026-11-10", { symptoms: { s1: true }, zones: { z1: 9 } })], throws: [], symptomNames: names.symptomNames, zoneNames: {} });
    expect(ids(a)).toEqual(["sa"]);
  });

  it("la entrenadora sin consentimiento no los ve (ámbito de dolor)", () => {
    const a = evaluateRules({ today: TODAY, rules: zr, checks: [c("2026-11-11", { zones: { z1: 5 }, symptoms: { s1: true } })], throws: [], ...names });
    expect(staffAlerts(a, { recovery: true, recoveryConsent: false, load: true })).toEqual([]);
    expect(staffAlerts(a, { recovery: true, recoveryConsent: true, load: false }).map((x) => x.message)).toEqual(["", ""]);
  });
});

// v3.8 AT6 · dolor por zona ligado a una sesión (ids y nombres sintéticos)
describe("reglas sobre el dolor tras la sesión", () => {
  const names = { zoneNames: { z1: "Zona A" } };
  const sp = (moments: Partial<{ during: boolean; hour: boolean; nextDay: boolean }>) => [rule("sp", "session-pain", { zone: "z1", max: 3, during: false, hour: false, nextDay: false, ...moments })];
  const p = (date: string, moment: "DURING" | "HOUR" | "NEXT_DAY", v: number) => ({ date, moment, zones: { z1: v } });

  it("solo cuentan los momentos marcados y avisa por encima del umbral, no en el umbral", () => {
    const data = [p("2026-11-11", "DURING", 2), p("2026-11-11", "HOUR", 4), p("2026-11-11", "NEXT_DAY", 3)];
    expect(ids(evaluateRules({ today: TODAY, rules: sp({ during: true }), checks: [], throws: [], sessionPain: data, ...names }))).toEqual([]);
    expect(ids(evaluateRules({ today: TODAY, rules: sp({ nextDay: true }), checks: [], throws: [], sessionPain: data, ...names }))).toEqual([]);
    const a = evaluateRules({ today: TODAY, rules: sp({ hour: true }), checks: [], throws: [], sessionPain: data, ...names });
    expect(ids(a)).toEqual(["sp"]);
    expect(a[0]).toMatchObject({ scope: "pain", kind: "session-pain", title: "Zona A 4/10 tras la sesión", publicTitle: "Zona A: dolor por encima del umbral tras una sesión" });
    expect(a[0].publicTitle).not.toMatch(/\d/); // la entrenadora no ve el umbral ni el valor
  });

  it("sin ningún momento marcado, sin dato o con datos de hace más de 3 días no avisa", () => {
    const data = [p("2026-11-11", "HOUR", 9)];
    expect(ids(evaluateRules({ today: TODAY, rules: sp({}), checks: [], throws: [], sessionPain: data, ...names }))).toEqual([]);
    expect(ids(evaluateRules({ today: TODAY, rules: sp({ hour: true }), checks: [], throws: [], ...names }))).toEqual([]);
    expect(ids(evaluateRules({ today: TODAY, rules: sp({ hour: true }), checks: [], throws: [], sessionPain: [p("2026-11-05", "HOUR", 9)], ...names }))).toEqual([]);
  });

  it("zona borrada (sin nombre): la regla deja de evaluarse", () => {
    expect(ids(evaluateRules({ today: TODAY, rules: sp({ hour: true }), checks: [], throws: [], sessionPain: [p("2026-11-11", "HOUR", 9)] }))).toEqual([]);
  });
});
