import { describe, expect, it } from "vitest";

import { DEFAULT_SHARED_SCOPES } from "@/lib/coach/scopes";

import { ageOn, CLAIM_SCOPES } from "./claim";

describe("E10 · reglas puras de reclamar la ficha", () => {
  it("la edad se cuenta por calendario: 14 el mismo día del cumpleaños, no antes", () => {
    expect(ageOn("2012-12-26", "2026-12-26")).toBe(14);
    expect(ageOn("2012-12-27", "2026-12-26")).toBe(13);
    expect(ageOn("2012-02-29", "2026-02-28")).toBe(13);
    expect(ageOn("2012-02-29", "2026-03-01")).toBe(14);
    expect(ageOn("2030-01-01", "2026-12-26")).toBeLessThan(0);
  });
  it("lo premarcado es lo mismo que en cualquier vínculo: ni recuperación ni nutrición", () => {
    expect(CLAIM_SCOPES.filter((s) => !s.health).map((s) => s.value).sort()).toEqual([...DEFAULT_SHARED_SCOPES].sort());
    expect(CLAIM_SCOPES.filter((s) => s.health).map((s) => s.value)).toEqual(["RECOVERY", "NUTRITION"]);
  });
});
