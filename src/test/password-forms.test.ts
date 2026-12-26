import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { listSources } from "./architecture";

/**
 * v3.14 · Si el JavaScript no ha cargado, el navegador envía el formulario él solo, y sin `method` lo hace por GET: la contraseña
 * acabaría en la URL, el historial y los registros del proxy. Todo formulario de un fichero con contraseñas o claves lleva
 * `method="post"` o una acción de servidor.
 */
const forms = (src: string) => [...src.matchAll(/<form\s[^<]*/g)].map((m) => m[0]);
const safe = (form: string) => /^<form\s+(method="post"|action=\{)/.test(form);

describe("formularios con contraseña", () => {
  const files = listSources("src").filter((f) => f.endsWith(".tsx") && /type="password"/.test(readFileSync(f, "utf8")));
  it("encuentra los que hay", () => expect(files.length).toBeGreaterThanOrEqual(4));
  it.each(files)("%s nunca envía por GET", (f) => {
    expect(forms(readFileSync(f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "")).filter((x) => !safe(x)).map((x) => x.slice(0, 80))).toEqual([]);
  });
  it("el detector funciona", () => {
    expect(safe('<form onSubmit={x}>')).toBe(false);
    expect(safe('<form method="post" onSubmit={x}>')).toBe(true);
  });
});
