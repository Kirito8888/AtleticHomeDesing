import { describe, expect, it } from "vitest";

import { effectiveGoals } from "./nutrient-goals";
import { buildReport, compressDays, DAILY_TABLE_MAX, normalizeRange, rangeDays } from "./report";

const goals = effectiveGoals({}, {}, "FEMALE");
const e = (date: string, kcal: number, nutrients = {}) => ({ date, kcal, proteinG: 10, carbsG: 20, fatG: 5, nutrients });

describe("informe de nutrición (NC4)", () => {
  it("la media usa solo los días con registro y nombra los que faltan", () => {
    const r = buildReport([e("2026-11-23", 2000, { iron: 10 }), e("2026-11-23", 500, { iron: 2 }), e("2026-11-24", 1500, { iron: 6 }), e("2026-11-26", 1000)], "2026-11-23", "2026-11-29", goals);
    expect(r.days).toBe(7);
    expect(r.logged).toEqual(["2026-11-23", "2026-11-24", "2026-11-26"]);
    expect(r.missing).toHaveLength(4);
    expect(r.missingRanges).toEqual(["mié 25/11", "vie 27/11 – dom 29/11"]);
    expect(r.avg?.kcal).toBe(1667); // 5000 / 3 días, no / 7
    const iron = r.rows.find((x) => x.key === "iron");
    expect(iron?.avg).toBe(6); // 18 / 3 días
    expect(iron?.status).toBe("low");
    expect(iron?.coverage).toBe(75);
  });

  it("un nutriente que no trae ninguna toma es «sin datos» (null, no 0)", () => {
    const r = buildReport([e("2026-11-23", 100)], "2026-11-23", "2026-11-29", goals);
    expect(r.rows.find((x) => x.key === "zinc")?.avg).toBeNull();
    expect(r.rows.find((x) => x.key === "zinc")?.status).toBe("none");
  });

  it("sin nada anotado no hay media y todo el rango se nombra como faltante", () => {
    const r = buildReport([], "2026-11-23", "2026-11-25", goals);
    expect(r.avg).toBeNull();
    expect(r.logged).toEqual([]);
    expect(r.missingRanges).toHaveLength(1);
  });

  it("ignora tomas fuera del rango", () => {
    const r = buildReport([e("2026-11-01", 9999)], "2026-11-23", "2026-11-29", goals);
    expect(r.entries).toBe(0);
  });

  it("tabla por día hasta 62 días y por mes si es más largo", () => {
    expect(buildReport([], "2026-10-01", "2026-11-30", goals).table.by).toBe("day"); // 61
    expect(rangeDays("2026-09-01", "2026-11-30")).toHaveLength(91);
    const long = buildReport([e("2026-09-10", 1000), e("2026-09-12", 2000), e("2026-11-05", 1800)], "2026-09-01", "2026-11-30", goals);
    expect(long.table.by).toBe("month");
    const sep = long.table.periods[0];
    expect(sep).toMatchObject({ key: "2026-09", days: 30, logged: 2 });
    expect(sep.avg?.kcal).toBe(1500);
    expect(long.table.periods[1].avg).toBeNull(); // octubre sin registro
    expect(DAILY_TABLE_MAX).toBe(62);
  });

  it("compressDays une días seguidos", () => {
    expect(compressDays(["2026-11-03", "2026-11-02", "2026-11-05"])).toEqual(["lun 2/11 – mar 3/11", "jue 5/11"]);
  });

  it("normalizeRange: por defecto 7 días, da la vuelta, no pasa de hoy y recorta", () => {
    expect(normalizeRange(undefined, undefined, "2026-12-02")).toEqual({ from: "2026-11-26", to: "2026-12-02", clipped: false });
    expect(normalizeRange("2026-12-01", "2026-11-20", "2026-12-02")).toMatchObject({ from: "2026-11-20", to: "2026-12-01" });
    expect(normalizeRange("2026-11-01", "2027-01-01", "2026-12-02").to).toBe("2026-12-02");
    expect(normalizeRange("xx", "2026-13-45", "2026-12-02")).toEqual({ from: "2026-11-26", to: "2026-12-02", clipped: false });
    expect(normalizeRange("1990-01-01", "2026-12-02", "2026-12-02").clipped).toBe(true);
  });
});
