// v3.8 AT6 · piezas puras del dolor por sesión: ventanas del aviso, peor valor, textos y claves.
import { describe, expect, it } from "vitest";

import { followUpDue, followUpKey, followUpText, momentFromSlug, MOMENT_SLUG, painInputSchema, worstPain } from "./session-pain";

const H = 3600e3;
const closed = new Date("2026-12-10T10:00:00Z");

describe("ventanas del aviso", () => {
  it("«a la hora» no antes de 1 h ni después de 12 h; «al día siguiente» entre 24 y 48 h", () => {
    const at = (h: number) => new Date(closed.getTime() + h * H);
    expect(followUpDue(closed, "HOUR", at(0.5))).toBe(false);
    expect(followUpDue(closed, "HOUR", at(1))).toBe(true);
    expect(followUpDue(closed, "HOUR", at(12))).toBe(true);
    expect(followUpDue(closed, "HOUR", at(13))).toBe(false);
    expect(followUpDue(closed, "NEXT_DAY", at(23))).toBe(false);
    expect(followUpDue(closed, "NEXT_DAY", at(24))).toBe(true);
    expect(followUpDue(closed, "NEXT_DAY", at(49))).toBe(false);
  });
});

describe("worstPain", () => {
  it("el peor valor de las zonas y momentos pedidos; sin dato = null (nunca 0)", () => {
    const v = { DURING: { a: 2, b: 0 }, NEXT_DAY: { a: 5 } };
    expect(worstPain(v, ["a"])).toBe(5);
    expect(worstPain(v, ["a"], ["DURING"])).toBe(2);
    expect(worstPain(v, ["b"])).toBe(0);
    expect(worstPain(v, ["c"])).toBeNull();
    expect(worstPain({}, ["a"])).toBeNull();
    expect(worstPain(v, ["a"], ["HOUR"])).toBeNull();
  });
});

describe("textos y claves", () => {
  it("el aviso es genérico: ni zonas, ni cifras, ni palabras de salud concretas", () => {
    for (const m of ["HOUR", "NEXT_DAY"] as const) {
      const t = followUpText(m, "/training/x/dolor");
      expect(`${t.title} ${t.body}`).not.toMatch(/\d|dolor|lesi|molest/i);
      expect(t.tag).toMatch(/^health-pain-/); // Telegram solo manda el texto genérico (SENSITIVE)
    }
  });
  it("una clave por sesión y momento", () => {
    expect(followUpKey("s1", "HOUR")).toBe("session-pain:s1:hour");
    expect(followUpKey("s1", "NEXT_DAY")).toBe("session-pain:s1:next-day");
  });
  it("la URL de la hoja usa un nombre corto y se lee de vuelta", () => {
    expect(momentFromSlug(MOMENT_SLUG.NEXT_DAY)).toBe("NEXT_DAY");
    expect(momentFromSlug("xx")).toBeNull();
  });
  it("valida: 0-10 enteros, zonas ≤ 20, momento conocido", () => {
    expect(painInputSchema.safeParse({ sessionId: "s", moment: "HOUR", zones: { a: 11 } }).success).toBe(false);
    expect(painInputSchema.safeParse({ sessionId: "s", moment: "HOUR", zones: { a: 2.5 } }).success).toBe(false);
    expect(painInputSchema.safeParse({ sessionId: "s", moment: "TARDE", zones: {} }).success).toBe(false);
    expect(painInputSchema.safeParse({ sessionId: "s", moment: "HOUR" }).success).toBe(true);
  });
});
