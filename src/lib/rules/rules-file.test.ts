import { describe, expect, it } from "vitest";

import { buildRulesFile, diffRules, parseRulesFile } from "./rules-file";

const row = { key: "gap", kind: "throw-gap", enabled: false, params: { hours: 20 }, message: null };

describe("fichero de reglas", () => {
  it("ida y vuelta", () => {
    const f = buildRulesFile([row], { notice: "x", exportedAt: "2030-01-01" });
    const p = parseRulesFile(JSON.parse(JSON.stringify(f)));
    expect(p).toEqual({ ok: true, rules: [row], invalid: [] });
  });
  it("rechaza otra versión, otro formato y claves desconocidas con mensaje claro", () => {
    expect(parseRulesFile({ format: "atlenza-rules", version: 2, rules: [] })).toMatchObject({ ok: false, error: expect.stringContaining("Versión") });
    expect(parseRulesFile({ format: "otro", version: 1, rules: [] })).toMatchObject({ ok: false });
    expect(parseRulesFile({ format: "atlenza-rules", version: 1, rules: [], extra: 1 })).toMatchObject({ ok: false, error: expect.stringContaining("extra") });
    expect(parseRulesFile([])).toMatchObject({ ok: false });
  });
  it("las reglas malas van a inválidas", () => {
    const p = parseRulesFile({
      format: "atlenza-rules",
      version: 1,
      rules: [row, { ...row, key: "a", params: { hours: 999 } }, { ...row, key: "b", params: { hours: 5, x: 1 } }, { ...row, key: "c", kind: "nope" }, { ...row, key: "d", zz: 1 }, row],
    });
    expect(p.ok && p.rules.length).toBe(1);
    expect(p.ok && p.invalid.map((i) => i.key)).toEqual(["a", "b", "c", "d", "gap"]);
  });
  it("diff", () => {
    const f = parseRulesFile({ format: "atlenza-rules", version: 1, rules: [row, { ...row, key: "n" }, { ...row, key: "m" }] });
    if (!f.ok) throw new Error();
    const d = diffRules([row, { ...row, key: "m", params: { hours: 1 } }], f.rules);
    expect([d.added.length, d.changed.length, d.same.length]).toEqual([1, 1, 1]);
  });
});
