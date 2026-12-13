import { describe, expect, it } from "vitest";

import { bodyMeasureSchema, measureChanges, progressPhotoLimits, PROGRESS_PHOTO_DEFAULTS, skinfoldSum, sundayOf, trendGirths, weeklyTrend } from "./body-measures";

describe("antropometría", () => {
  it("exige al menos una medida", () => {
    expect(bodyMeasureSchema.safeParse({ date: "2026-10-01" }).success).toBe(false);
    expect(bodyMeasureSchema.safeParse({ date: "2026-10-01", girths: { brazo: 32 } }).success).toBe(true);
  });
  it("la suma de pliegues solo con los 6", () => {
    expect(skinfoldSum({ triceps: 10, subescapular: 9, supraespinal: 7, abdominal: 12, muslo: 14, gemelo: 8 })).toBe(60);
    expect(skinfoldSum({ triceps: 10 })).toBeNull();
  });
  it("cambio de la primera a la última toma", () => {
    const all = { triceps: 10, subescapular: 9, supraespinal: 7, abdominal: 12, muslo: 14, gemelo: 8 };
    const c = measureChanges([
      { date: "2026-09-01", girths: { brazo: 32 }, skinfolds: all },
      { date: "2026-10-01", girths: { brazo: 33.5, muslo: 56 }, skinfolds: { ...all, abdominal: 9 } },
    ]);
    expect(c.girths).toEqual([expect.objectContaining({ key: "brazo", diff: 1.5 })]);
    expect(c.skinfoldSum?.diff).toBe(-3);
  });

  it("v3.8 AT7a · domingo de la semana lunes-domingo", () => {
    expect(sundayOf("2026-12-07")).toBe("2026-12-13"); // lunes
    expect(sundayOf("2026-12-12")).toBe("2026-12-13"); // sábado
    expect(sundayOf("2026-12-13")).toBe("2026-12-13"); // domingo
    expect(sundayOf("2026-12-14")).toBe("2026-12-20");
  });
  it("v3.8 AT7a · tendencia semanal: sin dato = null (nunca 0), última toma de la semana, suma solo con los 6", () => {
    const all = { triceps: 10, subescapular: 9, supraespinal: 7, abdominal: 12, muslo: 14, gemelo: 8 };
    const t = weeklyTrend(
      [
        { date: "2026-11-29", girths: { cintura: 70 }, skinfolds: all },
        { date: "2026-12-08", girths: { cintura: 69 }, skinfolds: { triceps: 9 } },
        { date: "2026-12-13", girths: { cintura: 68.5 }, skinfolds: {} },
      ],
      "2026-12-13",
      4,
    );
    expect(t.map((w) => w.sunday)).toEqual(["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"]);
    expect(t[0]).toEqual({ sunday: "2026-11-22", girths: expect.objectContaining({ cintura: null, brazo: null }), skinfoldSum: null });
    expect(t[1].girths.cintura).toBe(70);
    expect(t[1].skinfoldSum).toBe(60);
    expect(t[2].girths.cintura).toBeNull();
    expect(t[3].girths.cintura).toBe(68.5);
    expect(t[3].skinfoldSum).toBeNull(); // incompleta: no es 0 ni la de otra semana
    expect(Object.values(t[0].girths).every((v) => v === null)).toBe(true);
    expect(trendGirths(t)).toEqual(["cintura"]);
  });
  it("v3.8 AT7a · topes de fotos: de partida sin configurar, recortados al techo", () => {
    expect(progressPhotoLimits(null)).toMatchObject(PROGRESS_PHOTO_DEFAULTS);
    expect(progressPhotoLimits({ maxMb: 9, perSunday: 20 })).toMatchObject({ maxMb: 4, perSunday: 6, maxBytes: 4 * 1024 * 1024 });
    expect(progressPhotoLimits({ maxMb: 1, perSunday: 2 })).toMatchObject({ maxMb: 1, perSunday: 2 });
  });
});
