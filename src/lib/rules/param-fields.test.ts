import { describe, expect, it } from "vitest";

import { RULE_KIND_LIST, RULE_KINDS } from "./catalog";
import { PARAM_FIELDS } from "./param-fields";

describe("descriptores de parámetros", () => {
  it("cubren exactamente las claves de cada esquema, sin valores", () => {
    for (const k of RULE_KIND_LIST) {
      const keys = Object.keys((RULE_KINDS[k].params as unknown as { shape: object }).shape).sort();
      expect(PARAM_FIELDS[k].map((f) => f.name).sort()).toEqual(keys);
      for (const f of PARAM_FIELDS[k]) expect(Object.keys(f)).not.toContain("default");
    }
  });
  it("los rangos coinciden con el esquema", () => {
    for (const k of RULE_KIND_LIST) {
      for (const f of PARAM_FIELDS[k]) {
        if (f.type !== "number") continue;
        const ok = (v: number) => RULE_KINDS[k].params.safeParse(Object.fromEntries(PARAM_FIELDS[k].map((g) => [g.name, g.type === "number" ? (g === f ? v : g.min) : g.type === "bool" ? true : g.type === "enum" ? (g.options[0]?.value ?? (g.dynamic === "competitions" ? "all" : "id-de-prueba")) : undefined]))).success;
        expect(ok(f.min)).toBe(true);
        expect(ok(f.max)).toBe(true);
        expect(ok(f.min - 1)).toBe(false);
        expect(ok(f.max + 1)).toBe(false);
      }
    }
  });
});
