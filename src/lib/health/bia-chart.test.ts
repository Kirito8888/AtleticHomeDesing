import { describe, expect, it } from "vitest";

import { biaBand, biaSeries, fatRows } from "./bia-chart";

describe("biaBand / biaSeries", () => {
  it("media móvil de 7 días y banda en la unidad pedida", () => {
    const b = biaBand([{ date: "2026-11-01", value: 60 }, { date: "2026-11-02", value: 62 }, { date: "2026-11-20", value: 70 }], 2);
    expect(b[1]).toMatchObject({ mean: 61, lo: 59, hi: 63, n: 2 });
    expect(b[2]).toMatchObject({ mean: 70, n: 1 });
  });
  it("biaSeries conserva su forma (NC10a) y fatRows no mezcla las fuentes", () => {
    const bia = biaSeries([{ date: "2026-11-01", fatPct: 20 }]);
    expect(bia[0]).toEqual({ date: "2026-11-01", source: "bia", meanPct: 20, lo: 18, hi: 22, n: 1 });
    const rows = fatRows([{ date: "2026-11-01", source: "isak", fatPct: 15 }], bia);
    expect(rows[0]).toEqual({ date: "2026-11-01", isakPct: 15, biaPct: 20, band: [18, 22] });
  });
});
