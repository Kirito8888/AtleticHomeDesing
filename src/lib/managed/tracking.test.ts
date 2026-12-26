import { describe, expect, it } from "vitest";

import { daysBetween, fichaCompliance, formatMarkTime, groupMarks, type MarkRow, parseMarkTime } from "./tracking";
import { markSchema, sessionOutcomeSchema } from "./tracking-schema";

describe("E6 · tiempos", () => {
  it("lee segundos, minutos y horas; rechaza lo que no se entiende", () => {
    expect(parseMarkTime("12,34")).toBe(12.34);
    expect(parseMarkTime("12.3")).toBe(12.3);
    expect(parseMarkTime("1:02,35")).toBe(62.35);
    expect(parseMarkTime("1:02:03")).toBe(3723);
    expect(parseMarkTime("75")).toBe(75);
    for (const bad of ["", "0", "abc", "1:75", "-3", "1:2:3:4", "12,345"]) expect(parseMarkTime(bad), bad).toBeNull();
  });
  it("escribe con centésimas y sin arrastres de coma flotante", () => {
    expect(formatMarkTime(12.34)).toBe("12,34 s");
    expect(formatMarkTime(62.35)).toBe("1:02,35");
    expect(formatMarkTime(59.999)).toBe("1:00,00");
    expect(formatMarkTime(3723)).toBe("1:02:03,00");
  });
});

describe("E6 · marcas", () => {
  const m = (id: string, value: number, date: string, x: Partial<MarkRow> = {}): MarkRow => ({ id, key: "t:100", label: "100 m", value, lowerIsBetter: true, date, competition: false, fromSession: false, ...x });
  it("en tiempo gana el menor, en metros el mayor, y cada prueba va aparte", () => {
    const g = groupMarks([m("a", 12.5, "2026-10-01"), m("b", 12.1, "2026-09-01"), m("c", 40, "2026-08-01", { key: "m:DISCUS:1000", label: "Disco", lowerIsBetter: false }), m("d", 38, "2026-08-02", { key: "m:DISCUS:1000", label: "Disco", lowerIsBetter: false })]);
    expect(g.map((x) => [x.label, x.best.id, x.rows.map((r) => r.id)])).toEqual([["100 m", "b", ["a", "b"]], ["Disco", "c", ["d", "c"]]]);
  });
});

describe("E6 · cumplimiento por semanas", () => {
  it("4 semanas de lunes a domingo; no hecha y sin anotar en contra; lo de hoy pendiente no", () => {
    // 2026-10-08 es jueves → semanas del 14/9, 21/9, 28/9 y 5/10
    const c = fichaCompliance(
      [
        { date: "2026-09-13", status: "COMPLETED" }, // fuera de la ventana
        { date: "2026-09-14", status: "COMPLETED" },
        { date: "2026-10-04", status: "SKIPPED" },
        { date: "2026-10-05", status: "COMPLETED" },
        { date: "2026-10-06", status: "PLANNED" },
        { date: "2026-10-08", status: "PLANNED" },
        { date: "2026-10-12", status: "PLANNED" }, // semana que viene
      ],
      "2026-10-08",
    );
    expect(c.weeks.map((w) => [w.start, w.done, w.skipped, w.missed, w.pending, w.pct])).toEqual([
      ["2026-09-14", 1, 0, 0, 0, 100],
      ["2026-09-28", 0, 1, 0, 0, 0],
      ["2026-10-05", 1, 0, 1, 1, 50],
    ]);
    expect(c.total.pct).toBe(50);
    expect(fichaCompliance([], "2026-10-08").total.pct).toBeNull();
  });
  it("días entre fechas, también con el cambio de hora", () => expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2));
});

describe("E6 · los cuerpos no admiten salud", () => {
  it("campos de más → rechazo", () => {
    expect(sessionOutcomeSchema.safeParse({ status: "COMPLETED", rpe: 6 }).success).toBe(true);
    for (const k of ["feelings", "pain", "zoneFatigue", "weightKg"]) expect(sessionOutcomeSchema.safeParse({ status: "COMPLETED", [k]: 1 }).success, k).toBe(false);
    expect(sessionOutcomeSchema.safeParse({}).success).toBe(false);
    expect(markSchema.safeParse({ kind: "TRACK_TIME", distanceM: 100, value: 12, date: "2026-10-01", place: "X" }).success).toBe(false);
    expect(markSchema.safeParse({ kind: "TECHNICAL_MARK", event: "WEIGHT", value: 12, date: "2026-10-01" }).success).toBe(false);
  });
});
