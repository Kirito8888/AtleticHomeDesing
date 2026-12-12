import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { parseRule, RULE_KIND_LIST, RULE_KINDS, ruleInputSchema } from "./catalog";

/** Recorre un esquema de zod 4 y devuelve las rutas con valor por defecto (`default`/`prefault`/`catch`). */
function defaultsIn(schema: z.ZodType, path = "params"): string[] {
  const def = (schema as unknown as { _zod: { def: Record<string, unknown> & { type: string } } })._zod.def;
  if (["default", "prefault", "catch"].includes(def.type)) return [path];
  const kids: Array<[string, z.ZodType]> = [];
  if (def.type === "object") for (const [k, v] of Object.entries(def.shape as Record<string, z.ZodType>)) kids.push([`${path}.${k}`, v]);
  for (const k of ["innerType", "element", "in", "out", "left", "right"]) if (def[k]) kids.push([path, def[k] as z.ZodType]);
  if (Array.isArray(def.options)) for (const o of def.options as z.ZodType[]) kids.push([path, o]);
  return kids.flatMap(([p, s]) => defaultsIn(s, p));
}

describe("catálogo de tipos de regla (v3.7 AT1a)", () => {
  it.each(RULE_KIND_LIST)("«%s» no trae ningún valor por defecto", (kind) => {
    expect(defaultsIn(RULE_KINDS[kind].params)).toEqual([]);
    // Sin parámetros no vale: la usuaria tiene que escribir el número
    expect(RULE_KINDS[kind].params.safeParse({}).success).toBe(false);
  });

  it("el fichero no contiene .default( ni zonas inventadas por la app", () => {
    const src = readFileSync(join(__dirname, "catalog.ts"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toMatch(/\.(default|prefault|catch)\(/);
  });

  it("una regla con tipo desconocido, clave rara o parámetros fuera de rango no se evalúa", () => {
    expect(parseRule({ key: "a", kind: "inventado", params: {} })).toBeNull();
    expect(parseRule({ key: "con espacio", kind: "monotony", params: { max: 2 } })).toBeNull();
    expect(parseRule({ key: "a", kind: "pain-check", params: { field: "squeezePain", max: 11, repeat: false } })).toBeNull();
    expect(parseRule({ key: "a", kind: "pain-check", params: { field: "otraColumna", max: 3, repeat: false } })).toBeNull();
    expect(parseRule({ key: "a", kind: "monotony", params: { max: 2, extra: 1 } })).toBeNull(); // claves desconocidas
    expect(parseRule({ key: "a", kind: "monotony", params: { max: 2 }, message: "  " })).toEqual({ key: "a", kind: "monotony", params: { max: 2 }, message: null });
  });

  it("la entrada de alta valida los parámetros según el tipo", () => {
    expect(ruleInputSchema.safeParse({ key: "a", kind: "throw-gap", enabled: true, params: { hours: 30 } }).success).toBe(true);
    expect(ruleInputSchema.safeParse({ key: "a", kind: "throw-gap", enabled: true, params: { ratio: 1.2 } }).success).toBe(false);
    expect(ruleInputSchema.safeParse({ key: "a", kind: "throw-gap", enabled: true }).success).toBe(false);
  });
});
