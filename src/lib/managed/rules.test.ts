import { describe, expect, it } from "vitest";
import { deleteConfirmOk, retentionDue, ageOk, isManagedEmail, latestBirthYear, managedCreateSchema, managedEmail, MANAGED_EMAIL_DOMAIN } from "./rules";

describe("fichas gestionadas · reglas puras", () => {
  it("el email marcador no enruta y se reconoce", () => {
    const e = managedEmail("CkAbC123");
    expect(e).toBe(`ficha-ckabc123@${MANAGED_EMAIL_DOMAIN}`);
    expect(isManagedEmail(e)).toBe(true);
    expect(isManagedEmail("ana@correo.es")).toBe(false);
  });
  it("edad mínima 14 con solo el año de nacimiento", () => {
    expect(latestBirthYear(2026)).toBe(2011);
    expect(ageOk(2011, 2026)).toBe(true);
    expect(ageOk(2012, 2026)).toBe(false);
    expect(ageOk(undefined, 2026)).toBe(true);
  });
  it("exige alias, conformidad y año o categoría; rechaza campos de nombre, email o teléfono", () => {
    const ok = { alias: "Atleta A", category: "Sub-18", consent: true as const };
    expect(managedCreateSchema.safeParse(ok).success).toBe(true);
    expect(managedCreateSchema.safeParse({ ...ok, consent: false }).success).toBe(false);
    expect(managedCreateSchema.safeParse({ alias: "A", consent: true }).success).toBe(false);
    expect(managedCreateSchema.safeParse({ ...ok, email: "x@y.es" }).success).toBe(false);
    expect(managedCreateSchema.safeParse({ ...ok, phone: "600" }).success).toBe(false);
    expect(managedCreateSchema.safeParse({ ...ok, name: "Nombre Real" }).success).toBe(false);
  });
});

describe("E11 · borrar y retener (puro)", () => {
  it("confirmación escrita: el alias exacto, nunca vacío", () => {
    expect(deleteConfirmOk("Atleta 1", " Atleta 1 ")).toBe(true);
    expect(deleteConfirmOk("Atleta 1", "atleta 1")).toBe(false);
    expect(deleteConfirmOk("  ", "")).toBe(false);
  });
  it("retención: sin meses o sin archivar no avisa; fin de mes sin desbordar", () => {
    const d = (s: string) => new Date(`${s}T12:00:00Z`);
    expect(retentionDue(d("2020-01-01"), null, d("2030-01-01"))).toBe(false);
    expect(retentionDue(null, 6, d("2030-01-01"))).toBe(false);
    expect(retentionDue(d("2029-01-31"), 1, d("2029-02-27"))).toBe(false);
    expect(retentionDue(d("2029-01-31"), 1, d("2029-02-28"))).toBe(true);
    expect(retentionDue(d("2029-06-15"), 12, d("2030-06-14"))).toBe(false);
    expect(retentionDue(d("2029-06-15"), 12, d("2030-06-15"))).toBe(true);
  });
});
