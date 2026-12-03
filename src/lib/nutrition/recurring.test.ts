import { describe, expect, it } from "vitest";

import { describeRule, occursOn, recurringCreateSchema, type RecurringRule } from "./recurring";

const rule = (r: Partial<RecurringRule>): RecurringRule => ({ repeat: "DAILY", weekdays: [], everyN: null, startDate: "2026-10-01", endDate: null, ...r });

describe("recurrentes (NC7)", () => {
  it("diario: desde el inicio y hasta el fin, ambos incluidos", () => {
    const r = rule({ endDate: "2026-10-05" });
    expect(occursOn(r, "2026-09-30")).toBe(false);
    expect(occursOn(r, "2026-10-01")).toBe(true);
    expect(occursOn(r, "2026-10-05")).toBe(true);
    expect(occursOn(r, "2026-10-06")).toBe(false);
  });
  it("ciertos días: usa el día de la semana del calendario (0 = domingo)", () => {
    const r = rule({ repeat: "WEEKDAYS", weekdays: [1, 3] }); // lunes y miércoles
    expect(occursOn(r, "2026-10-05")).toBe(true); // lunes
    expect(occursOn(r, "2026-10-06")).toBe(false);
    expect(occursOn(r, "2026-10-07")).toBe(true);
    expect(occursOn(r, "2026-10-11")).toBe(false); // domingo
  });
  it("cada N días cuenta desde el inicio, también al cruzar el cambio de hora (calendario, no horas)", () => {
    const r = rule({ repeat: "EVERY_N", everyN: 3, startDate: "2026-10-24" });
    expect(["2026-10-24", "2026-10-27", "2026-10-30"].map((d) => occursOn(r, d))).toEqual([true, true, true]); // el 25-oct cambia la hora
    expect(occursOn(r, "2026-10-26")).toBe(false);
    expect(occursOn(rule({ repeat: "EVERY_N", everyN: null }), "2026-10-02")).toBe(false);
  });
  it("validación: días y N obligatorios según la repetición; el fin no antecede al inicio", () => {
    const b = { kind: "MEAL", mealTemplateId: "x", mealType: "LUNCH", startDate: "2026-10-01" };
    expect(recurringCreateSchema.safeParse({ ...b, repeat: "DAILY" }).success).toBe(true);
    expect(recurringCreateSchema.safeParse({ ...b, repeat: "WEEKDAYS" }).success).toBe(false);
    expect(recurringCreateSchema.safeParse({ ...b, repeat: "EVERY_N" }).success).toBe(false);
    expect(recurringCreateSchema.safeParse({ ...b, repeat: "EVERY_N", everyN: 1 }).success).toBe(false);
    expect(recurringCreateSchema.safeParse({ ...b, repeat: "DAILY", endDate: "2026-09-01" }).success).toBe(false);
    expect(recurringCreateSchema.safeParse({ kind: "FOOD", foodProductId: "f", mealType: "SNACK", startDate: "2026-10-01", repeat: "DAILY" }).success).toBe(false); // falta quantityG
  });
  it("describe la regla", () => {
    expect(describeRule(rule({}))).toBe("Cada día");
    expect(describeRule(rule({ repeat: "EVERY_N", everyN: 4 }))).toBe("Cada 4 días");
    expect(describeRule(rule({ repeat: "WEEKDAYS", weekdays: [0, 1] }))).toBe("lunes, domingo");
  });
});
