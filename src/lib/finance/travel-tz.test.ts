import { describe, expect, it } from "vitest";

import { travelSchema } from "./travel-schema";
import { shiftMin, type TravelConfig, travelPlan, tzOffsetMin } from "./travel-tz";

const cfg: TravelConfig = { fromTz: "Europe/Madrid", toTz: "Asia/Tokyo", arriveOn: "2026-07-02", bed: "23:00", wake: "07:00", stepMin: 60, daysBefore: 3 };

describe("cambio de huso v3.27", () => {
  it("usa el horario de verano de cada día", () => {
    expect(tzOffsetMin("Europe/Madrid", "2026-07-02")).toBe(120);
    expect(tzOffsetMin("Europe/Madrid", "2026-01-02")).toBe(60);
    expect(shiftMin("Europe/Madrid", "Asia/Tokyo", "2026-07-02")).toBe(420);
    expect(shiftMin("Europe/Madrid", "America/New_York", "2026-07-02")).toBe(-360);
  });

  it("elige el camino corto", () => {
    expect(shiftMin("Pacific/Auckland", "America/Los_Angeles", "2026-07-02")).toBe(300);
  });

  it("hacia el este se adelanta antes de salir y en destino se acerca 1 h al día", () => {
    const p = travelPlan(cfg, "2026-07-01", "2026-07-04");
    expect(p.shiftMin).toBe(420);
    expect(p.rows.slice(0, 3).map((r) => [r.date, r.bed, r.wake])).toEqual([
      ["2026-06-28", "22:00", "06:00"],
      ["2026-06-29", "21:00", "05:00"],
      ["2026-06-30", "20:00", "04:00"],
    ]);
    // Llegada: faltan 4 h, así que en hora de Tokio el cuerpo pide acostarse a las 03:00
    expect(p.rows[3]).toEqual({ date: "2026-07-02", where: "destino", bed: "03:00", wake: "11:00", remainingMin: 240 });
    expect(p.adjustedOn).toBe("2026-07-06");
    expect(p.atEventMin).toBe(120);
  });

  it("hacia el oeste se retrasa y se adapta a 1,5 h al día", () => {
    const p = travelPlan({ ...cfg, toTz: "America/New_York", daysBefore: 0 }, "2026-07-02", null);
    expect(p.rows.map((r) => r.bed)).toEqual(["17:00", "18:30", "20:00", "21:30", "23:00"]);
    expect(p.atEventMin).toBeNull();
  });

  it("sin diferencia no hay horarios", () => {
    expect(travelPlan({ ...cfg, toTz: "Europe/Paris" }, "2026-07-01", "2026-07-03")).toMatchObject({ shiftMin: 0, rows: [], atEventMin: null });
  });

  it("el esquema rechaza zonas y horas inventadas", () => {
    expect(travelSchema.safeParse(cfg).success).toBe(true);
    expect(travelSchema.safeParse({ ...cfg, toTz: "Marte/Olympus" }).success).toBe(false);
    expect(travelSchema.safeParse({ ...cfg, bed: "25:00" }).success).toBe(false);
  });
});
