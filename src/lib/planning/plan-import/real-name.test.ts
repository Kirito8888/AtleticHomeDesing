// v3.11 E4 · aviso del nombre real en el plan de una ficha (puro, datos ficticios).
import { describe, expect, it } from "vitest";

import { mesoPdf } from "@/test/plan-fixtures";

import { parsePlanUpload } from "./files";
import { hasNameLabel, nameTokens, nameWarnings } from "./real-name";

describe("nombre real en el plan de una ficha", () => {
  it("reconoce la línea etiquetada y no confunde frases normales", () => {
    for (const s of ["Nombre: Persona", "Atleta : Persona", "Objetivo\nNOMBRE Y APELLIDOS: P. F.", "Inicio · Deportista: X"]) expect(hasNameLabel(s), s).toBe(true);
    for (const s of ["Nombre:", "El atleta corre: rápido", "Pon nombre al ejercicio", "Sentadilla: 3 × 5"]) expect(hasNameLabel(s), s).toBe(false);
  });
  it("busca por palabras enteras, sin tildes ni partículas", () => {
    expect(nameTokens("  María del Río  de la Ó ")).toEqual(["maria", "rio"]);
    expect(nameTokens("de la")).toEqual([]);
  });
  it("PDF sin nombre: ningún aviso; con «Atleta:», dice dónde y nunca repite el nombre del fichero", async () => {
    const clean = await parsePlanUpload([{ name: "p.pdf", bytes: mesoPdf() }]);
    expect(nameWarnings(clean.mesos, clean.labelled, "")).toEqual([]);
    expect(nameWarnings(clean.mesos, clean.labelled, "Persona Ficticia")).toEqual([]);
    const up = await parsePlanUpload([{ name: "p.pdf", bytes: mesoPdf("Persona Ficticia") }]);
    const w = nameWarnings(up.mesos, up.labelled, "");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/introducción/);
    expect(w.join(" ")).not.toMatch(/Ficticia/);
    expect(nameWarnings(up.mesos, up.labelled, "FICTÍCIA")).toHaveLength(2);
    // «Ana» no salta por «semana» ni «manos»: palabra entera
    expect(nameWarnings(clean.mesos, [], "Ana")).toEqual([]);
  });
  it("línea etiquetada que no se importa: avisa de que no pasa al plan", async () => {
    const clean = await parsePlanUpload([{ name: "p.pdf", bytes: mesoPdf() }]);
    expect(nameWarnings(clean.mesos, ["p.pdf"], "")[0]).toMatch(/no se importa/);
  });
});
