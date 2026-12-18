// v3.10.1: toda columna cifrada con la clave de datos tiene que recorrerla la rotación (`rotate.ts`).
// Antes de este test, nueve tablas (NC9, NC14, AT5, AT6 y Strava) se quedaban con la clave anterior.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
const rotate = readFileSync(join(root, "src/lib/security/rotate.ts"), "utf8");

/** Columnas cifradas que no van por la tabla de `rotate.ts`, cada una con su motivo. */
const EXEMPT: Record<string, string> = {
  "User.totpSecret": "clave propia (TOTP_ENCRYPTION_KEY): bloque «2FA» de reencryptAll",
};

/** `Modelo.campo` de cada columna con `// cifrado…` en la línea o con nombre `*Sealed`/`sealed`. */
function sealedColumns(): string[] {
  const out: string[] = [];
  let model = "";
  for (const line of schema.split("\n")) {
    const m = /^model (\w+) \{/.exec(line);
    if (m) model = m[1];
    if (!model || /^\s*\/\//.test(line)) continue;
    const f = /^\s+(\w+)\s+String\??/.exec(line);
    if (!f) continue;
    const field = f[1];
    if (/\/\/\s*cifrad[oa]\b/i.test(line) || /(^s|S)ealed$/.test(field) || field === "totpSecret") out.push(`${model}.${field}`);
  }
  return out;
}

describe("rotación de claves: cobertura", () => {
  const cols = sealedColumns();

  it("encuentra las columnas cifradas del esquema", () => {
    // Si este número baja, el detector se ha roto (no que haya menos cifrado).
    expect(cols.length).toBeGreaterThanOrEqual(19);
    expect(cols).toEqual(expect.arrayContaining(["MorningCheck.data", "SessionPain.data", "StravaLink.tokenSealed", "BodyMeasure.sealed", "SafetyTrip.data"]));
  });

  it.each(cols.filter((c) => !EXEMPT[c]))("%s se vuelve a cifrar en rotate.ts", (col) => {
    const [model, field] = col.split(".");
    const delegate = model[0].toLowerCase() + model.slice(1);
    const block = new RegExp(`prisma\\.${delegate}\\.findMany\\([^\\n]*${field}: true[^\\n]*prisma\\.${delegate}\\.update\\(`);
    expect(block.test(rotate), `${col}: añade su tabla a \`tables\` en src/lib/security/rotate.ts (o a EXEMPT con el motivo)`).toBe(true);
  });
});
