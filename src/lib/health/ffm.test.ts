import { describe, expect, it } from "vitest";

import { biaSeries, fatRows } from "./bia-chart";
import { FFM_APPROX_LABEL, pickFfm } from "./ffm";

const isak = (date: string, weightKg = 80, fatKg = 10, source: "manual" | "import" = "manual") => ({ date, source, weightKg, fatKg });
const bia = { date: "2026-12-01", fatPct: 25, weightKg: 80 };

describe("masa libre de grasa (NC10a)", () => {
  it("con ISAK de ≤ 90 días usa el ISAK aunque la báscula diga otra cosa", () => {
    const r = pickFfm({ today: "2026-12-02", isak: [isak("2026-10-20")], bia, weightKg: 80 });
    expect(r).toMatchObject({ source: "isak", kg: 70, approximate: false });
  });
  it("ISAK caducado (> 90 días) o ausente: la báscula, marcada como aproximada", () => {
    const old = pickFfm({ today: "2026-12-02", isak: [isak("2026-08-01")], bia, weightKg: 80 });
    expect(old).toMatchObject({ source: "bia", kg: 60, approximate: true });
    expect(pickFfm({ today: "2026-12-02", isak: [], bia, weightKg: 80 })?.approximate).toBe(true);
    expect(FFM_APPROX_LABEL).toBe("aproximada (bioimpedancia)");
  });
  it("sin ISAK ni báscula (o sin peso): null, nunca se inventa", () => {
    expect(pickFfm({ today: "2026-12-02", isak: [], bia: null, weightKg: 80 })).toBeNull();
    expect(pickFfm({ today: "2026-12-02", isak: [], bia, weightKg: null })).toBeNull();
  });
  it("solo cuentan los orígenes manual e import", () => {
    expect(pickFfm({ today: "2026-12-02", isak: [{ ...isak("2026-11-30"), source: "apple" as never }], bia: null, weightKg: 80 })).toBeNull();
  });
});

describe("serie de la báscula (NC10a)", () => {
  it("media de 7 días y banda de ±2 puntos", () => {
    const rows = biaSeries([
      { date: "2026-11-01", fatPct: 20 },
      { date: "2026-11-03", fatPct: 22 },
      { date: "2026-11-20", fatPct: 30 },
    ]);
    expect(rows[1]).toMatchObject({ meanPct: 21, lo: 19, hi: 23, n: 2 });
    expect(rows[2]).toMatchObject({ meanPct: 30, n: 1 });
  });
  it("el ISAK y la báscula van en columnas distintas, sin mezclarse", () => {
    const f = fatRows([{ date: "2026-11-03", source: "isak", fatPct: 15 }], biaSeries([{ date: "2026-11-03", fatPct: 22 }]));
    expect(f).toEqual([{ date: "2026-11-03", isakPct: 15, biaPct: 22, band: [20, 24] }]);
  });
});
