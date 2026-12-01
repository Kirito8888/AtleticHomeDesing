import { describe, expect, it } from "vitest";

import { eatenAtFromTime, madridTimeOf, shiftEatenAt } from "./entry-time";

describe("hora de la toma (Madrid)", () => {
  it("verano e invierno", () => {
    expect(eatenAtFromTime("2026-07-10", "08:30").toISOString()).toBe("2026-07-10T06:30:00.000Z");
    expect(eatenAtFromTime("2026-12-10", "08:30").toISOString()).toBe("2026-12-10T07:30:00.000Z");
  });
  it("conserva la hora de pared al cambiar de día aunque cambie el horario", () => {
    const t = eatenAtFromTime("2026-10-24", "21:15"); // verano
    const moved = shiftEatenAt(t, "2026-10-26")!; // ya invierno
    expect(madridTimeOf(moved)).toBe("21:15");
    expect(moved.toISOString()).toBe("2026-10-26T20:15:00.000Z");
  });
  it("sin hora sigue sin hora; mismo día no cambia", () => {
    expect(shiftEatenAt(null, "2026-10-26")).toBeNull();
    const t = eatenAtFromTime("2026-10-24", "21:15");
    expect(shiftEatenAt(t, "2026-10-24")).toBe(t);
  });
});
