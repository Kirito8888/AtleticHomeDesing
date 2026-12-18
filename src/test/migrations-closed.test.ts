// AT14 · Convención de migraciones (docs/arquitectura.md § Migraciones): nombre, una abierta como mucho (la más nueva),
// las cerradas no cambian (hash de `migration.sql` y del SQL de datos), las de reparación son idempotentes y
// `EXPECTED_MIGRATION` de doctor.sh apunta a la última. Sin BD.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const MIG = path.join(root, "prisma/migrations");
const DATA = path.join(root, "prisma/data-migrations");
const closedFile = JSON.parse(readFileSync(path.join(root, "prisma/closed-migrations.json"), "utf8")) as { migrations: Record<string, { sql: string; data?: string }> };
const closed = closedFile.migrations;

/** sha256 del fichero con finales de línea normalizados (un checkout con CRLF no cuenta como cambio). */
const hash = (f: string) => createHash("sha256").update(readFileSync(f, "utf8").replace(/\r\n/g, "\n")).digest("hex");
const dirs = readdirSync(MIG, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const NAME = /^\d{14}_v\d+_\d+(_\d+)?_[a-z0-9]+(_[a-z0-9]+)*$/;
const LEGACY_NAMES = new Set(["20261005074118_init"]);

describe("convención de migraciones", () => {
  it("nombre AAAAMMDDhhmmss_vX_Y[_Z]_motivo (en minúsculas) y con migration.sql", () => {
    const bad = dirs.filter((d) => !LEGACY_NAMES.has(d) && !NAME.test(d));
    expect(bad, "nombres fuera de la convención").toEqual([]);
    expect(dirs.filter((d) => !existsSync(path.join(MIG, d, "migration.sql")))).toEqual([]);
  });

  it("ninguna migración cerrada ha cambiado ni desaparecido", () => {
    const changed: string[] = [];
    for (const [name, want] of Object.entries(closed)) {
      const f = path.join(MIG, name, "migration.sql");
      if (!existsSync(f)) {
        changed.push(`${name}: ya no existe (una migración cerrada no se borra ni se renombra)`);
        continue;
      }
      if (hash(f) !== want.sql) changed.push(`${name}/migration.sql`);
      const d = path.join(DATA, `${name}.sql`);
      if (want.data && (!existsSync(d) || hash(d) !== want.data)) changed.push(`data-migrations/${name}.sql`);
      if (!want.data && existsSync(d)) changed.push(`data-migrations/${name}.sql (nuevo en una migración cerrada)`);
    }
    expect(changed, "una migración cerrada no se edita: el cambio va en la migración abierta de la versión o en una nueva con IF NOT EXISTS").toEqual([]);
  });

  it("como mucho una abierta, y es la más nueva", () => {
    const open = dirs.filter((d) => !closed[d]);
    expect(open.length, `más de una migración abierta: ${open.join(", ")} (al cerrar una versión: node scripts/dev/close-migration.mjs)`).toBeLessThanOrEqual(1);
    if (open.length) expect(open[0], "la migración abierta debe ser posterior a todas las cerradas").toBe(dirs.at(-1));
  });

  it("todo SQL de datos corresponde a una migración", () => {
    const orphan = readdirSync(DATA).filter((f) => f.endsWith(".sql") && !dirs.includes(f.replace(/\.sql$/, "")));
    expect(orphan).toEqual([]);
  });

  it("las de reparación son idempotentes (IF NOT EXISTS o DO … EXCEPTION)", () => {
    const risky = /^\s*(CREATE (UNIQUE )?INDEX|CREATE TABLE|ALTER TABLE .* ADD COLUMN|CREATE TYPE|ALTER TABLE .* ADD CONSTRAINT|ALTER TYPE .* ADD VALUE)/i;
    const bad: string[] = [];
    for (const d of dirs.filter((n) => /_repair$/.test(n))) {
      readFileSync(path.join(MIG, d, "migration.sql"), "utf8").split("\n").forEach((line, i) => {
        if (risky.test(line) && !/IF NOT EXISTS/i.test(line)) bad.push(`${d}:${i + 1}`);
        if (/^\s*DO \$\$/.test(line) && !/EXCEPTION WHEN duplicate_object/i.test(line) && !/IF NOT EXISTS/i.test(line)) bad.push(`${d}:${i + 1} (DO sin EXCEPTION)`);
      });
    }
    expect(bad).toEqual([]);
  });

  it("EXPECTED_MIGRATION de doctor.sh es la última migración", () => {
    const m = readFileSync(path.join(root, "scripts/ops/doctor.sh"), "utf8").match(/^EXPECTED_MIGRATION="([^"]+)"/m);
    expect(m?.[1]).toBe(dirs.at(-1));
  });
});
