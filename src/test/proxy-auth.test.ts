import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { resolveSpec, specifiers } from "./architecture";

/**
 * AT13b (v3.10) · El proxy solo comprueba la firma del token (`auth-proxy.ts`), sin base de datos: así el prefetch de los
 * enlaces no lee `User` en cada petición. La revocación la comprueban el layout de `(app)` (`pageUser`), las páginas
 * y las API. Si el proxy volviera a redirigir «con sesión» desde /login, un token revocado haría un bucle /login ↔ /.
 */
const read = (p: string) => readFileSync(p, "utf8");

/** Ficheros de src que alcanza `start` por sus imports (incluidos los de tipos: más estricto). */
function reach(start: string): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const f = queue.shift()!;
    for (const spec of specifiers(read(f))) {
      const r = resolveSpec(f, spec);
      if (r && r.startsWith("src/") && /\.(ts|tsx)$/.test(r) && !seen.has(r)) {
        seen.add(r);
        queue.push(r);
      }
    }
  }
  return seen;
}

describe("AT13b · proxy sin base de datos", () => {
  it("el proxy usa `auth-proxy`, no `auth`", () => {
    const code = read("src/proxy.ts");
    expect(code).toMatch(/from "@\/auth-proxy"/);
    expect(code).not.toMatch(/from "@\/auth"/);
  });

  it("nada de lo que importa el proxy llega a Prisma ni a `auth.ts`", () => {
    const files = [...reach("src/proxy.ts")];
    expect(files.filter((f) => /lib\/prisma|generated\/prisma|src\/auth\.ts$/.test(f))).toEqual([]);
    for (const f of files) expect(specifiers(read(f)).filter((s) => /prisma/.test(s))).toEqual([]);
  });

  it("la callback `jwt` del proxy no consulta nada", () => {
    expect(read("src/auth-proxy.ts")).not.toMatch(/prisma|findUnique|fetch\(/);
  });

  it("la redirección «con sesión fuera de /login» vive en el layout de (auth) con la comprobación completa", () => {
    expect(read("src/proxy.ts")).not.toMatch(/AUTH_PATHS|new URL\("\/", req\.nextUrl\)/);
    const layout = read("src/app/(auth)/layout.tsx");
    expect(layout).toMatch(/currentSession\(\)/);
    expect(layout).toMatch(/redirect\("\/"\)/);
  });

  it("el layout de (app) comprueba la sesión antes de pintar nada", () => {
    const layout = read("src/app/(app)/layout.tsx");
    const body = layout.slice(layout.indexOf("export default async function"));
    expect(body.indexOf("await pageUser()")).toBeGreaterThan(-1);
    expect(body.indexOf("await pageUser()")).toBeLessThan(body.indexOf("return"));
  });
});
