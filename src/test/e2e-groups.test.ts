// AT14 · Grupos de E2E por versión en scripts/dev/e2e.sh: toda suite de package.json está en `all` (salvo las de
// medición, que no son pruebas), ninguna se repite y cada grupo solo nombra suites que existen.
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const sh = readFileSync(path.join(root, "scripts/dev/e2e.sh"), "utf8");
const scripts = Object.keys((JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts).filter((k) => /^e2e(:|$)/.test(k));
const list = (name: string) => {
  const m = sh.match(new RegExp(`^${name}="([^"]*)"`, "m"));
  if (!m) throw new Error(`falta ${name} en e2e.sh`);
  return m[1].split(/\s+/).filter(Boolean);
};
const GROUPS = { "v3.7": "V3_7", "v3.8": "V3_8", "v3.9": "V3_9", "v3.10": "V3_10", "v3.16": "V3_16", "v3.17": "V3_17", "v3.18": "V3_18", "v3.21": "V3_21", "v3.22": "V3_22", "v3.23": "V3_23", "v3.24": "V3_24", "v3.25": "V3_25", "v3.26": "V3_26", "v3.27": "V3_27", "v3.28": "V3_28", "v3.29": "V3_29" } as const;
/** Medición de coste, no prueba de comportamiento: fuera de `all` a propósito. */
const NOT_IN_ALL = new Set(["e2e:refresh-cost"]);
/** Fuera de la CI, con su motivo. Una suite nueva va en `ci.yml`; aquí solo lo que no puede correr a cualquier hora. */
const NOT_IN_CI: Record<string, string> = {
  "e2e:refresh-cost": "medición, no prueba",
  "e2e:hoy-atleta": "de 23:00 a 06:00 de Madrid «Ahora» no propone comida y falla",
};

describe("grupos de E2E (e2e.sh)", () => {
  const all = ["ALL_REST", ...Object.values(GROUPS), "ALL_TAIL"].flatMap(list);

  it("`all` = todas las suites de package.json, sin repetir", () => {
    expect(all.length).toBe(new Set(all).size);
    expect(scripts.filter((s) => !all.includes(s) && !NOT_IN_ALL.has(s)), "suite que no corre en e2e.sh all").toEqual([]);
    expect(all.filter((s) => !scripts.includes(s)), "e2e.sh nombra una suite que no existe").toEqual([]);
  });

  it("cada grupo de versión tiene suites y su caso en el `case`", () => {
    for (const [group, v] of Object.entries(GROUPS)) {
      expect(list(v).length).toBeGreaterThan(0);
      expect(sh).toContain(`${group}) args="$args $${v}" ;;`);
    }
  });

  it("`all` corre lo transversal (a11y, declaración, seguridad) al final", () => {
    expect(all.slice(-3)).toEqual(["e2e:a11y", "e2e:v30t", "e2e:security"]);
  });

  it("la CI corre todas las suites, salvo las excluidas con motivo", () => {
    const ci = readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
    const main = [...ci.matchAll(/npm run (e2e(?::[\w-]+)?)(?=\s)/g)].map((m) => m[1]);
    const extra = [...ci.matchAll(/suites: "([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/).map((s) => `e2e:${s}`));
    const inCi = [...main, ...extra];
    expect(extra.length).toBe(new Set(extra).size);
    expect(scripts.filter((s) => !inCi.includes(s) && !(s in NOT_IN_CI)), "suite que la CI no corre").toEqual([]);
    expect(inCi.filter((s) => !scripts.includes(s)), "ci.yml nombra una suite que no existe").toEqual([]);
  });
});
