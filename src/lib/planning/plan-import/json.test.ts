// v3.9 AT9 · Plan en JSON: validación con ruta del campo y conversión al mesociclo común. Datos sintéticos.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { fieldPath, looksLikeJson, parsePlanJson, parsePlanJsonBytes, planThrowCap } from "./json";

const fixture = (v: 1 | 2) => JSON.parse(readFileSync(join(__dirname, "__fixtures__", `plan-sintetico-v${v}.json`), "utf8"));
const errorsOf = (input: unknown) => {
  const r = parsePlanJson(input);
  if (r.ok) throw new Error("se esperaba error");
  return r.errors;
};

describe("plan JSON (AT9)", () => {
  it("convierte el fixture: días con clave estable, %RM y kg, rampa, tope de lanzamientos y semanas", () => {
    const r = parsePlanJson(fixture(1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = r.meso;
    expect([m.code, m.name, m.start, m.end, m.version]).toEqual(["J1", "Acumulación sintética", "2027-01-04", "2027-01-17", "1"]);
    expect(m.days.map((d) => [d.key, d.code, d.weekday, d.type])).toEqual([
      ["J1|-|2027-01-04|1", "S1", "Lunes", "STRENGTH"],
      ["J1|-|2027-01-06|1", "S1", "Miércoles", "TECHNICAL"],
      ["J1|-|2027-01-11|1", "S2", "Lunes", "STRENGTH"],
    ]);
    const rows = m.days[0].blocks.flatMap((b) => (b.kind === "table" ? b.rows : []));
    expect(rows.map((x) => [x.exercise, x.sets, x.load, x.rir, x.ramp])).toEqual([
      ["Sentadilla", "2 × 5", "50 %", "", true],
      ["Sentadilla", "3 × 5", "75 %", "2", false],
      ["Press banca", "3 × 6", "70 %", "2", false],
      ["Plancha", "3 × 30 s", "", "", false],
    ]);
    expect(m.days[2].blocks.flatMap((b) => (b.kind === "table" ? b.rows : []))[1].load).toBe("40 kg");
    expect(planThrowCap(m.days[1].blocks)).toBe(30);
    expect(planThrowCap(m.days[0].blocks)).toBeNull();
    expect(m.weeks.map((w) => [w.number, w.title, w.start, w.end])).toEqual([
      [1, "Entrada", "2027-01-04", "2027-01-10"],
      [2, "Carga", "2027-01-11", "2027-01-17"],
    ]);
    expect(m.intro).toEqual([{ title: "Objetivo", text: "Plan de ejemplo con datos inventados." }]);
  });

  it("rechaza otro formato u otra versión del formato", () => {
    expect(errorsOf({ ...fixture(1), format: "otro" })).toEqual(["format: se esperaba «atlenza-plan»"]);
    expect(errorsOf({ ...fixture(1), version: 2 })[0]).toMatch(/^version: versión del formato 2 no admitida/);
    expect(errorsOf([])[0]).toMatch(/no es un objeto JSON/);
  });

  it("errores con la ruta del campo", () => {
    const p = fixture(1);
    p.semanas[1].dias[0].bloques[0].filas[0].pctRM = 80; // errata
    p.semanas[0].dias[0].bloques[1].filas[1].kg = 60; // pctRm y kg a la vez
    p.semanas[0].dias[1].fecha = "2027-02-30";
    delete p.semanas[1].dias[0].titulo;
    p.semanas[0].dias[0].tipo = "natación";
    const e = errorsOf(p);
    expect(e).toContain("semanas[1].dias[0].bloques[0].filas[0]: clave desconocida «pctRM»");
    expect(e).toContain("semanas[0].dias[1].fecha: esa fecha no existe");
    expect(e).toContain("semanas[1].dias[0].titulo: falta este campo");
    expect(e.some((x) => x.startsWith("semanas[0].dias[0].tipo: valor no admitido"))).toBe(true);
    expect(e).toContain("semanas[0].dias[0].bloques[1].filas[1].kg: usa pctRm, kg o carga, no varios");
  });

  it("fechas fuera del mesociclo o de su semana, semanas repetidas", () => {
    const p = fixture(1);
    p.semanas[0].dias[1].fecha = "2027-01-12";
    p.semanas[1].dias[0].fecha = "2027-01-20";
    let e = errorsOf(p);
    expect(e).toContain("semanas[0].dias[1].fecha: fuera de su semana (2027-01-04 – 2027-01-10)");
    expect(e).toContain("semanas[1].dias[0].fecha: fuera del mesociclo (2027-01-04 – 2027-01-17)");
    const q = fixture(1);
    q.semanas[1].numero = 1;
    e = errorsOf(q);
    expect(e).toContain("semanas[1].numero: la semana 1 está repetida");
  });

  it("bloque de tipo desconocido y JSON roto", () => {
    const p = fixture(1);
    p.semanas[0].dias[1].bloques[0] = { tipo: "video", texto: "x" };
    expect(errorsOf(p)).toContain("semanas[0].dias[1].bloques[0].tipo: tiene que ser «texto», «tabla» o «porque»");
    const r = parsePlanJsonBytes(new TextEncoder().encode("{ no es json"));
    expect(r).toEqual({ ok: false, errors: ["(fichero): no es un JSON válido (UTF-8)"] });
  });

  it("el ejemplo de docs/formato-plan-json.md es válido", () => {
    const doc = readFileSync(join(__dirname, "../../../../docs/formato-plan-json.md"), "utf8");
    const example = /## Ejemplo[\s\S]*?```json\n([\s\S]*?)```/.exec(doc)?.[1];
    expect(example).toBeTruthy();
    const r = parsePlanJson(JSON.parse(example!));
    expect(r.ok ? r.meso.days.length : r.errors).toBe(2);
  });

  it("ruta y detección", () => {
    expect(fieldPath(["semanas", 2, "dias", 0, "fecha"])).toBe("semanas[2].dias[0].fecha");
    expect(fieldPath([])).toBe("(fichero)");
    expect(looksLikeJson("plan.bin", new TextEncoder().encode("  \n{\"a\":1}"))).toBe(true);
    expect(looksLikeJson("plan.pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(false);
    expect(looksLikeJson("plan.JSON", new Uint8Array())).toBe(true);
  });
});
