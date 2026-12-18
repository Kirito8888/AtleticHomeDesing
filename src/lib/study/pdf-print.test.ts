// AT14 · PDF sin navegador: opciones de impresión, pie de autoría, cola y pasadas del manual con un paginador falso.
// El render real con Chromium se prueba en E2E (`e2e:v25o` manual, `e2e:asesor` informe de nutrición).
import { describe, expect, it } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { renderNutritionReportHtml } from "@/lib/nutrition/report-pdf";

import { allowedPrintUrl, buildManualPasses, createPdfQueue, PDF_FOOTER, PDF_PAGE_OPTIONS } from "./pdf-print";
import { allCodes, fakeManual, manualAiSchema, marker, normalizeManual, renderManualHtml } from "./practical-manual";

const INSTALLATION = /localhost|https?:\/\/|\b\d{1,3}(\.\d{1,3}){3}\b/;
const manual = (s = "fuente de prueba para el manual práctico") => normalizeManual(manualAiSchema.parse(fakeManual(s)));
const unescape = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

/**
 * Paginador falso: «imprime» el HTML tal cual y lo parte por los saltos de página del CSS del manual (portada, índice
 * por tareas, una página por sección, índice alfabético). Con `indexGrows`, el índice ocupa 2 páginas en cuanto lleva
 * números reales (sin el marcador «000»): obliga a una 3.ª pasada.
 */
function fakePrinter(opts: { indexGrows?: boolean } = {}) {
  const htmls: string[] = [];
  const render = async (html: string) => {
    htmls.push(html);
    return new TextEncoder().encode(html);
  };
  const texts = async (pdf: Uint8Array) => {
    const html = new TextDecoder().decode(pdf);
    const pages = html.split(/(?=<div class="task-index">|<section class="sec"|<section class="idx-sec")/).map((p) => p.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]+>/g, ""));
    if (opts.indexGrows && !/>000</.test(html)) pages.splice(2, 0, "(continuación del índice)");
    return pages;
  };
  return { htmls, render, texts };
}

describe("opciones de impresión", () => {
  it("A4, fondo, @page del CSS y cabecera vacía", () => {
    expect(PDF_PAGE_OPTIONS).toMatchObject({ format: "A4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: "<span></span>" });
  });
  it("cada página lleva el pie de autoría (v3.2 N) y nada de la instalación", () => {
    expect(PDF_PAGE_OPTIONS.footerTemplate).toBe(PDF_FOOTER);
    expect(unescape(PDF_FOOTER.replace(/<[^>]+>/g, ""))).toBe(AUTHORSHIP_NOTICE);
    expect(PDF_FOOTER).not.toMatch(INSTALLATION);
    expect(PDF_FOOTER).not.toMatch(/<script/i);
  });
  it("al imprimir solo pasan about: y data:", () => {
    expect(allowedPrintUrl("about:blank")).toBe(true);
    expect(allowedPrintUrl("data:image/png;base64,AAAA")).toBe(true);
    for (const u of ["http://localhost/x.png", "https://ejemplo.invalid/f.css", "file:///etc/passwd", "ws://x"]) expect(allowedPrintUrl(u)).toBe(false);
  });
});

describe("HTML de origen", () => {
  it("manual: autocontenido, sin JS ni recursos externos, con el marcador de cada receta", () => {
    const m = manual();
    const html = renderManualHtml(m);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/<script|<link|<img|src=|url\(/i);
    expect(html).not.toMatch(INSTALLATION);
    for (const c of allCodes(m)) expect(html).toContain(marker(c));
  });
  it("manual: el texto de la IA va escapado", () => {
    const m = normalizeManual(manualAiSchema.parse({ title: "<script>alert(1)</script>", sections: [{ name: "A & B", recipes: [{ title: '<img src=x onerror="y">', steps: ["paso"] }] }] }));
    const html = renderManualHtml(m);
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img");
    expect(html).toContain("A &amp; B");
  });
  it("informe de nutrición: autocontenido, sin JS ni recursos externos y con «sin datos» en vez de 0", () => {
    const html = renderNutritionReportHtml({
      from: "2026-12-01", to: "2026-12-07", days: 7, logged: ["2026-12-01"], missing: ["2026-12-02"], missingRanges: ["2 dic"],
      avg: { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 70 } as never, rows: [],
      table: { by: "day", periods: [{ label: "1 dic", days: 1, logged: 1, avg: { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 70 } }, { label: "2 dic", days: 1, logged: 0, avg: null }] } as never,
    });
    expect(html).not.toMatch(/<script|<link|<img|src=|url\(/i);
    expect(html).not.toMatch(INSTALLATION);
    expect(html).toContain("@page{size:A4");
    expect(html).toContain("Días sin registro (no cuentan en la media): 2 dic");
    expect(html).toMatch(/<td>2 dic<\/td><td>0 de 1<\/td><td>sin datos<\/td>/);
  });
});

describe("pasadas del manual (índice con la página real)", () => {
  it("2 renders si la paginación no cambia; el índice cita la página real de cada receta", async () => {
    const m = manual();
    const p = fakePrinter();
    await buildManualPasses(m, p.render, p.texts);
    expect(p.htmls).toHaveLength(2);
    expect(p.htmls[0]).toMatch(/\[A1\][^[]*?>000</);
    const index = (await p.texts(new TextEncoder().encode(p.htmls[1])))[1];
    // portada 1 · índice 2 · sección A 3 · sección B 4
    expect(index).toMatch(/\[A1\][^[]*?3/);
    expect(index).toMatch(/\[A2\][^[]*?3/);
    expect(index).toMatch(/\[B1\][^[]*?4/);
    expect(p.htmls[1]).toContain("Índice alfabético");
    expect(p.htmls[1]).not.toMatch(/>000</);
  });

  it("si poner los números mueve las páginas, hay otra pasada con las nuevas", async () => {
    const m = manual();
    const p = fakePrinter({ indexGrows: true });
    await buildManualPasses(m, p.render, p.texts);
    expect(p.htmls).toHaveLength(3);
    const index = (await p.texts(new TextEncoder().encode(p.htmls[2])))[1];
    expect(index).toMatch(/\[A1\][^[]*?4/);
    expect(index).toMatch(/\[B1\][^[]*?5/);
  });

  it("como mucho 4 renders aunque la paginación no se estabilice", async () => {
    let n = 0;
    const render = async (html: string) => new TextEncoder().encode(html);
    const texts = async (pdf: Uint8Array) => {
      n++;
      const html = new TextDecoder().decode(pdf);
      return [...Array(n).fill("relleno"), html]; // cada lectura empuja las recetas una página más
    };
    let renders = 0;
    await buildManualPasses(manual(), async (h) => (renders++, render(h)), texts);
    expect(renders).toBe(4);
  });
});

// Cola de PDF acotada (v2.11 B3 · O17): con un render falso de duración controlada.
describe("cola del renderizador PDF", () => {
  const gate = () => {
    let open!: () => void;
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  };

  it("dos manuales simultáneos se encolan sin pisarse", async () => {
    const q = createPdfQueue();
    const trace: string[] = [];
    const mk = (name: string) => {
      const p = fakePrinter();
      return { texts: p.texts, render: async (html: string) => {
        trace.push(`${name}:ini`);
        await new Promise((r) => setTimeout(r, 15));
        trace.push(`${name}:fin`);
        return p.render(html);
      } };
    };
    const A = mk("A");
    const B = mk("B");
    await Promise.all([q.run(() => buildManualPasses(manual(), A.render, A.texts)), q.run(() => buildManualPasses(manual(), B.render, B.texts))]);
    expect(trace.lastIndexOf("A:fin")).toBeLessThan(trace.indexOf("B:ini"));
    expect(q.stats()).toEqual({ running: false, waiting: 0 });
  });

  it("con 1 en curso y 3 esperando, el siguiente recibe 503 al instante", async () => {
    const q = createPdfQueue({ maxWaiting: 3, timeoutMs: 5_000 });
    const g = gate();
    const jobs = [q.run(() => g.p), q.run(async () => 1), q.run(async () => 2), q.run(async () => 3)];
    expect(q.stats()).toEqual({ running: true, waiting: 3 });
    expect(() => q.assertCapacity()).toThrow(/ocupado/);
    await expect(q.run(async () => 4)).rejects.toMatchObject({ status: 503 });
    g.open();
    expect(await Promise.all(jobs)).toEqual([undefined, 1, 2, 3]);
    expect(q.stats()).toEqual({ running: false, waiting: 0 });
    expect(() => q.assertCapacity()).not.toThrow();
  });

  it("libera el turno aunque el trabajo falle", async () => {
    const q = createPdfQueue();
    const bad = q.run(async () => {
      throw new Error("boom");
    });
    const next = q.run(async () => "ok");
    await expect(bad).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ok");
    expect(q.stats()).toEqual({ running: false, waiting: 0 });
  });

  it("503 si la espera en cola pasa del tiempo máximo, y la cola queda limpia", async () => {
    const q = createPdfQueue({ maxWaiting: 3, timeoutMs: 30 });
    const g = gate();
    const first = q.run(() => g.p);
    const late = q.run(async () => 1);
    await expect(late).rejects.toMatchObject({ status: 503 });
    expect(q.stats()).toEqual({ running: true, waiting: 0 });
    g.open();
    await first;
    expect(q.stats()).toEqual({ running: false, waiting: 0 });
  });
});
