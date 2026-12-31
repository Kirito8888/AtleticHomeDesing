import { describe, expect, it } from "vitest";

import { median, type RunUpCheckRow, sortMarks, summarizeRunUp, windBand } from "./run-up";
import { runUpCheckSchema, runUpSchema } from "./run-up-schema";

const check = (distanceM: number, windMs: number | null, offsetCm: number | null = null): RunUpCheckRow => ({ id: "x", date: "2026-10-01", distanceM, windMs, offsetCm, place: null, note: null });

describe("talonamiento v3.27", () => {
  it("tramos de viento: a favor desde +1, en contra desde −1; sin dato aparte", () => {
    expect([1, 0.9, -0.9, -1, null].map(windBand)).toEqual(["favor", "calma", "calma", "contra", "sin"]);
  });

  it("mediana de la salida y de la distancia a la línea, con las pisadas", () => {
    const s = summarizeRunUp([check(30, 1.5, 10), check(31, 2, -4), check(32, 1, null), check(29, -2, 0)]);
    expect(s).toEqual([
      { band: "favor", count: 3, distanceM: 31, offsetCm: 3, fouls: 1 },
      { band: "contra", count: 1, distanceM: 29, offsetCm: 0, fouls: 0 },
    ]);
  });

  it("sin apuntes no hay cifras; sin dato de línea es null, no 0", () => {
    expect(summarizeRunUp([])).toEqual([]);
    expect(summarizeRunUp([check(30, null)])[0].offsetCm).toBeNull();
    expect(median([])).toBeNull();
    expect(median([1, 4])).toBe(2.5);
  });

  it("las marcas van de la más lejana a la más cercana", () => {
    expect(sortMarks([{ label: "b", distanceM: 2 }, { label: "a", distanceM: 30 }]).map((m) => m.label)).toEqual(["a", "b"]);
  });

  it("el esquema rechaza pruebas sin carrera, sin marcas y campos de más", () => {
    const ok = { event: "JAVELIN", name: "Completa", marks: [{ label: "Salida", distanceM: 32.5 }] };
    expect(runUpSchema.safeParse(ok).success).toBe(true);
    expect(runUpSchema.safeParse({ ...ok, event: "SHOT_PUT" }).success).toBe(false);
    expect(runUpSchema.safeParse({ ...ok, marks: [] }).success).toBe(false);
    expect(runUpSchema.safeParse({ ...ok, userId: "otra" }).success).toBe(false);
    expect(runUpCheckSchema.safeParse({ date: "2026-10-01", distanceM: 30, windMs: NaN }).success).toBe(false);
    expect(runUpCheckSchema.safeParse({ date: "2026-10-01", distanceM: null }).success).toBe(false);
  });
});
