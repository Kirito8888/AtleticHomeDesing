import { describe, expect, it } from "vitest";

import { fichaFeeCreateSchema, type FichaFee, incomeDescription, mentionsAlias, monthSchema, monthSummary, shiftMonth } from "./fees";

const f = (id: string, status: "PENDING" | "PAID", dueDate: string, amountCents: number, paidAt: string | null = null): FichaFee => ({ id, concept: id, amountCents, dueDate, status, paidAt });

describe("E9 · resumen mensual", () => {
  const fees = [f("a", "PAID", "2026-11-01", 1000, "2026-12-03"), f("b", "PAID", "2026-12-01", 500, "2026-11-30"), f("c", "PENDING", "2026-12-31", 250), f("d", "PENDING", "2026-11-30", 125), f("e", "PENDING", "2027-01-01", 9999)];
  it("cobrado por fecha de pago; pendiente por vencimiento; lo de meses anteriores, aparte; lo futuro no", () => {
    expect(monthSummary(fees, "2026-12")).toMatchObject({ paidCents: 1000, pendingCents: 250, lateCents: 125 });
    expect(monthSummary(fees, "2026-11")).toMatchObject({ paidCents: 500, pendingCents: 125, lateCents: 0 });
    expect(monthSummary([], "2026-12")).toMatchObject({ paidCents: 0, pendingCents: 0, lateCents: 0 });
  });
  it("meses: cambio de año y formato", () => {
    expect([shiftMonth("2026-12", 1), shiftMonth("2027-01", -1)]).toEqual(["2027-01", "2026-12"]);
    expect(["2026-13", "2026-1", "x"].every((m) => !monthSchema.safeParse(m).success)).toBe(true);
  });
});

describe("E9 · el alias no llega a Finanzas", () => {
  it("lo reconoce como palabra, sin tildes ni mayúsculas, y no da falsos positivos con alias cortos", () => {
    expect(mentionsAlias("Mensualidad de LUCÍA (enero)", "Lucia")).toBe(true);
    expect(mentionsAlias("Cuota Atleta-Vallas", "Atleta Vallas")).toBe(true);
    expect(mentionsAlias("Cuota enero", "A")).toBe(false);
    expect(incomeDescription("Enero", "Lucía")).toBe("Cuota · Enero");
    expect(incomeDescription("Enero Lucia", "Lucía")).toBe("Cuota de entrenamiento");
  });
});

it("E9 · importe como lo escribe una persona; campos de más fuera", () => {
  const ok = { concept: "Enero", amount: "25,50", dueDate: "2026-12-01" };
  expect(fichaFeeCreateSchema.safeParse(ok).success).toBe(true);
  for (const amount of ["0", "-5", "abc", "25,505"]) expect(fichaFeeCreateSchema.safeParse({ ...ok, amount }).success, amount).toBe(false);
  expect(fichaFeeCreateSchema.safeParse({ ...ok, phone: "600" }).success).toBe(false);
});
