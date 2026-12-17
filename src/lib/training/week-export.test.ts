// v3.9 AT10 · exportar la semana (puro): ida y vuelta del plan con el importador de AT9, pie de autoría y salud solo
// cuando se pide. Datos sintéticos.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { parsePlanJson } from "@/lib/planning/plan-import/json";
import type { PlanRow } from "@/lib/planning/plan-import/types";

import { emptyByKind } from "./throw-count";
import { buildWeekJson, planFileFor, renderWeekMarkdown, rowToFile, type StoredMeso, type WeekData } from "./week-export";

const fixture = JSON.parse(readFileSync(join(__dirname, "../planning/plan-import/__fixtures__/plan-sintetico-v1.json"), "utf8"));

/** El bloque tal como queda guardado tras importar el fixture de AT9. */
function storedFromFixture(): StoredMeso {
  const r = parsePlanJson(fixture);
  if (!r.ok) throw new Error(r.errors.join("; "));
  const m = r.meso;
  return { code: m.code, name: m.name, start: m.start, end: m.end, version: m.version, intro: m.intro, annexes: m.annexes, weeks: m.weeks, hasVariants: false, days: m.days.map((d) => ({ key: d.key, variant: d.variant, week: d.week, code: d.code, date: d.date, relDay: d.relDay, title: d.title, durationMin: d.durationMin, competition: d.competition, type: d.type, weekTitle: d.weekTitle, blocks: d.blocks })) };
}

const row = (r: Partial<PlanRow>): PlanRow => ({ exercise: "Sentadilla", sets: "", load: "", rir: "", rest: "", how: "", ramp: false, ...r });

const data = (extra: Partial<WeekData> = {}): WeekData => ({
  monday: "2027-01-04",
  sunday: "2027-01-10",
  exportedAt: "2027-01-11T08:00:00.000Z",
  notice: AUTHORSHIP_NOTICE,
  mesos: [storedFromFixture()],
  jsonMeso: "J1",
  sessions: [
    {
      date: "2027-01-06",
      title: "Técnica de lanzamiento",
      type: "TECHNICAL",
      status: "COMPLETED",
      durationMin: 70,
      srpe: 6,
      load: 420,
      plan: { meso: "J1", code: "S1" },
      strength: [],
      throws: { counted: 28, all: 34, byKind: { ...emptyByKind(), FULL: 28, WARMUP: 6 } },
      alerts: [],
    },
  ],
  privateSkipped: 0,
  week: { counted: 28, all: 34, byKind: { ...emptyByKind(), FULL: 28, WARMUP: 6 }, configured: true, cap: null },
  alerts: [],
  alertsDay: "2027-01-10",
  health: null,
  ...extra,
});

describe("filas del plan → fichero", () => {
  it("forma canónica: series × reps, %RM, kg y RIR numérico", () => {
    expect(rowToFile(row({ sets: "3 × 5", load: "75 %", rir: "2", rest: "3 min" }))).toEqual({ row: { ejercicio: "Sentadilla", series: 3, reps: 5, pctRm: 75, rir: 2, descanso: "3 min" }, lost: [] });
    expect(rowToFile(row({ sets: "3 × 8", load: "42,5 kg" })).row).toMatchObject({ series: 3, reps: 8, kg: 42.5 });
    expect(rowToFile(row({ sets: "3 × 30 s", ramp: true })).row).toMatchObject({ series: 3, reps: "30 s", rampa: true });
  });
  it("lo que no es canónico va como texto y vuelve idéntico (sin pérdidas)", () => {
    for (const r of [row({ sets: "2-3 × 8-10", load: "RPE 8", rir: "1-2" }), row({ sets: "3x5", load: "75%" }), row({ sets: "3 ×", load: "75,25 %" })]) {
      const out = rowToFile(r);
      expect(out.lost).toEqual([]);
    }
  });
  it("lo que el formato no admite se nombra (plan con IA)", () => {
    expect(rowToFile(row({ sets: "3 × 5", equipment: ["barra"] })).lost[0]).toMatch(/plan con IA/);
  });
});

describe("plan de la semana → fichero de AT9", () => {
  it("solo los días de la semana, parcial y sin pérdidas: el importador devuelve lo mismo", () => {
    const p = planFileFor(storedFromFixture(), "2027-01-04", "2027-01-10");
    expect(p.losses).toEqual([]);
    expect(p.keysChange).toBe(false);
    const f = p.file!;
    expect(f.parcial).toEqual({ desde: "2027-01-04", hasta: "2027-01-10" });
    expect((f.semanas as Array<{ numero: number; dias: unknown[] }>).map((w) => [w.numero, w.dias.length])).toEqual([[1, 2]]);
    // Ida y vuelta: el mismo plan que en el fixture para esos días (con su tope de lanzamientos)
    expect((f.semanas as unknown[])[0]).toEqual(fixture.semanas[0]);
    const back = parsePlanJson(f);
    expect(back.ok && back.meso.scope).toEqual({ from: "2027-01-04", to: "2027-01-10" });
  });
  it("un bloque con versiones A/B no va en JSON (el formato no las admite)", () => {
    expect(planFileFor({ ...storedFromFixture(), hasVariants: true }, "2027-01-04", "2027-01-10")).toMatchObject({ file: null, reason: expect.stringMatching(/versiones/) });
  });
  it("una semana sin días del bloque no trae plan", () => {
    expect(planFileFor(storedFromFixture(), "2027-02-01", "2027-02-07").file).toBeNull();
  });
});

describe("JSON y markdown de la semana", () => {
  it("JSON: formato de AT9 + pie de autoría idéntico + registro; sin salud si no se pide", () => {
    const j = buildWeekJson(data());
    expect(j).toMatchObject({ format: "atlenza-plan", version: 1, notice: AUTHORSHIP_NOTICE });
    expect(parsePlanJson(j).ok).toBe(true);
    const reg = j.registro as Record<string, unknown>;
    expect(reg).toMatchObject({ datosDeSalud: false, lanzamientos: { cuentan: 28, todos: 34 } });
    expect(reg.salud).toBeUndefined();
  });
  it("JSON con salud solo si viene `health`", () => {
    const j = buildWeekJson(data({ health: { painLog: [{ date: "2027-01-06", session: "T", moment: "Durante", zones: { "Zona sintética": 4 } }], feelings: [], morning: [], measures: [] } }));
    expect(JSON.stringify(j)).toContain("Zona sintética");
    expect(JSON.stringify(buildWeekJson(data()))).not.toContain("Zona sintética");
  });
  it("sin plan esta semana: `atlenza-semana` con lo hecho (no es un plan)", () => {
    const j = buildWeekJson(data({ mesos: [], jsonMeso: null }));
    expect(j).toMatchObject({ format: "atlenza-semana", notice: AUTHORSHIP_NOTICE, registro: { plan: { incluido: false } } });
  });
  it("markdown legible: plan, hecho, lanzamientos por tipo, avisos y pie; la salud no sale sin pedirla", () => {
    const md = renderWeekMarkdown(data());
    expect(md).toContain("# Semana del 4 al 10 de enero de 2027");
    expect(md).toContain(AUTHORSHIP_NOTICE);
    expect(md).toContain("| Sentadilla | 3 × 5 | 75 % | 2 | 3 min | — |");
    expect(md).toContain("**Tope de lanzamientos.** Como mucho 30 lanzamientos en esta sesión.");
    expect(md).toMatch(/Lanzamientos: 34 en total, 28 cuentan/);
    expect(md).toContain("| Calentamiento | 6 |");
    expect(md).toContain("No incluida.");
    expect(md).not.toContain("### Dolor por sesión");
  });
});
