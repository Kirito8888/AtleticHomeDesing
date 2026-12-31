import { describe, expect, it } from "vitest";

import { bedtime, type BedtimeConfig } from "./bedtime";

const cfg: BedtimeConfig = { wake: "07:00", latencyMin: 15, prepMin: 60, maxDebtExtraMin: 60, hardExtraMin: 30 };
const base = { targetH: 8, debtH: 0, firstStart: null, hard: false };

describe("v3.22 · hora de acostarse", () => {
  it("sin hora de levantarse no recomienda nada", () => {
    expect(bedtime({ ...cfg, wake: null }, base)).toBeNull();
  });
  it("levantarse − sueño − lo que tarda en dormirse", () => {
    expect(bedtime(cfg, base)).toMatchObject({ bedtime: "22:45", wake: "07:00", early: false, sleepMin: 480 });
  });
  it("suma la deuda repartida con tope, y la sesión exigente", () => {
    expect(bedtime(cfg, { ...base, debtH: 2 })).toMatchObject({ debtExtraMin: 30, bedtime: "22:15" });
    expect(bedtime(cfg, { ...base, debtH: 20, hard: true })).toMatchObject({ debtExtraMin: 60, hardExtraMin: 30, bedtime: "21:15" });
  });
  it("una sesión temprana adelanta el despertar; una tardía no lo retrasa", () => {
    expect(bedtime(cfg, { ...base, firstStart: "07:00" })).toMatchObject({ wake: "06:00", early: true, bedtime: "21:45" });
    expect(bedtime(cfg, { ...base, firstStart: "18:00" })).toMatchObject({ wake: "07:00", early: false });
  });
  it("sin noches registradas lo dice y no suma; puede caer pasada la medianoche", () => {
    expect(bedtime(cfg, { ...base, debtH: null })).toMatchObject({ noSleepData: true, debtExtraMin: 0 });
    expect(bedtime({ ...cfg, wake: "10:00" }, { ...base, targetH: 7 })).toMatchObject({ bedtime: "02:45" });
  });
});
