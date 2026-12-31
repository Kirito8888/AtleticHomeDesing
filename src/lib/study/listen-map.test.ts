import { describe, expect, it } from "vitest";

import { mindMap } from "@/lib/study/mind-map";
import type { Summary } from "@/lib/study/pack-schema";
import { pickVoice, splitForSpeech, summaryToSpeech } from "@/lib/study/speech";

const summary: Summary = {
  topic: "Permisos",
  levels: {
    safe: [{ title: "chmod", concepts: ["Cambia permisos"], commands: [{ syntax: "chmod 755 f", options: [], typicalError: "olvidar -R", paths: [] }], tables: [{ title: "Bits", headers: ["Valor", "Permiso"], rows: [["4", "lectura"]] }], traps: ["777 no"], mnemonics: [], errata: [], evidence: "chmod cambia" }],
    probable: [],
    extra: [],
  },
  tenMinutes: ["uno", "dos", "tres", "cuatro", "cinco"],
  selfTest: { questions: [], practicals: [] },
  solutions: { questions: [], practicals: [] },
};

describe("escuchar el resumen", () => {
  it("parte en frases cortas sin perder palabras", () => {
    const text = "palabra ".repeat(100).trim();
    const parts = splitForSpeech(text, 50);
    expect(parts.every((p) => p.length <= 50)).toBe(true);
    expect(parts.join(" ")).toBe(text);
  });
  it("«10 minutos» lee solo eso; «todo», también tablas y trampas", () => {
    expect(summaryToSpeech(summary, "ten")).toEqual(["Permisos", "Si solo tengo diez minutos.", "uno", "dos", "tres", "cuatro", "cinco"]);
    const all = summaryToSpeech(summary, "all");
    expect(all).toContain("Valor: 4, Permiso: lectura");
    expect(all).toContain("Trampa: 777 no");
    expect(all).not.toContain("Probable.");
  });
  it("prefiere una voz española del aparato", () => {
    const v = (lang: string, localService: boolean) => ({ lang, localService });
    expect(pickVoice([v("en-US", true), v("es-ES", false), v("es-MX", true)])).toEqual(v("es-MX", true));
    expect(pickVoice([v("en-US", true)])).toBeNull();
  });
});

describe("mapa mental", () => {
  it("tema → prioridad → bloque → ideas, sin niveles vacíos", () => {
    const m = mindMap(summary);
    expect(m.label).toBe("Permisos");
    expect(m.children.map((c) => c.label)).toEqual(["Cae seguro"]);
    expect(m.children[0].children[0].children.map((c) => c.kind)).toEqual(["concept", "command", "table", "trap"]);
  });
});
