import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { resolveSpec } from "./architecture";

/**
 * AT13 (v3.10) · `zod` (~110 KB sin comprimir) iba en el JS de «Hoy», `/training`, `/recovery` y `/nutrition`
 * porque componentes de cliente importaban funciones puras o etiquetas de módulos que además declaran esquemas.
 * Este test recorre, desde cada página, los componentes `"use client"` que alcanza y falla si alguno llega a `zod`
 * por imports de valor (los `import type` se borran al compilar y no cuentan).
 */
const PAGES = ["src/app/(app)/(home)/page.tsx", "src/app/(app)/training/(index)/page.tsx", "src/app/(app)/recovery/(index)/page.tsx", "src/app/(app)/nutrition/(index)/page.tsx"];

const VALUE_IMPORT = /^\s*(?:import|export)\s+(?!type\b)([^"';]*?)\s+from\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm;

/** Especificadores de imports de valor (sin `import type` ni `{ type A, type B }`). */
function valueSpecs(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(VALUE_IMPORT)) {
    if (m[3]) {
      out.push(m[3]);
      continue;
    }
    const what = m[1].trim();
    if (what.startsWith("{")) {
      const names = what.slice(1, what.lastIndexOf("}")).split(",").map((s) => s.trim()).filter(Boolean);
      if (names.length && names.every((n) => n.startsWith("type "))) continue;
    }
    out.push(m[2]);
  }
  return out;
}

const read = (p: string) => readFileSync(p, "utf8");
const isClient = (p: string) => /^\s*["']use client["']/.test(read(p));
const local = (from: string, spec: string) => {
  const r = resolveSpec(from, spec);
  return r && r.startsWith("src/") && /\.(ts|tsx)$/.test(r) ? r : null;
};

/** Componentes de cliente que alcanza una página (sin entrar en ellos). */
function clientRoots(page: string): string[] {
  const roots = new Set<string>();
  const seen = new Set([page]);
  const queue = [page];
  while (queue.length) {
    const f = queue.shift()!;
    if (f !== page && isClient(f)) {
      roots.add(f);
      continue;
    }
    for (const spec of valueSpecs(read(f))) {
      const r = local(f, spec);
      if (r && !seen.has(r)) {
        seen.add(r);
        queue.push(r);
      }
    }
  }
  return [...roots];
}

/** Cadena de imports de valor desde `start` hasta `zod`, o null. */
function chainToZod(start: string): string[] | null {
  const seen = new Set([start]);
  const queue: string[][] = [[start]];
  while (queue.length) {
    const chain = queue.shift()!;
    const f = chain[chain.length - 1];
    for (const spec of valueSpecs(read(f))) {
      if (spec === "zod" || spec.startsWith("zod/")) return [...chain, "zod"];
      const r = local(f, spec);
      if (r && !seen.has(r)) {
        seen.add(r);
        queue.push([...chain, r]);
      }
    }
  }
  return null;
}

describe("AT13 · zod fuera del JS de cliente de las cuatro páginas medidas", () => {
  it("valueSpecs ignora los imports solo de tipos", () => {
    expect(valueSpecs('import type { A } from "a";\nimport { type B, type C } from "b";\nimport { type D, e } from "d";\nimport "e";\nexport { f } from "f";')).toEqual(["d", "e", "f"]);
  });

  for (const page of PAGES) {
    it(page, () => {
      const roots = clientRoots(page);
      expect(roots.length).toBeGreaterThan(0);
      const chains = roots.map(chainToZod).filter((c): c is string[] => c != null);
      expect(chains.map((c) => c.join(" → "))).toEqual([]);
    });
  }
});
