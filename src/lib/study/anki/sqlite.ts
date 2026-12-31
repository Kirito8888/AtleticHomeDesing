import "server-only";

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

// SQLite viene con Node: así no hay que añadir ninguna dependencia. `getBuiltinModule` evita que el empaquetador intente resolverlo.
const sqlite = () => process.getBuiltinModule("node:sqlite");

async function inTemp<T>(fn: (file: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(/* turbopackIgnore: true */ tmpdir(), "anki-"));
  try {
    return await fn(path.join(/* turbopackIgnore: true */ dir, "c.db"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Las tablas nuevas de Anki ordenan los nombres con una regla propia (`unicase`) que SQLite no conoce, y sin ella no deja ni leerlas.
 * Se cambia en la copia temporal por una de serie, del mismo largo; aquí solo se recorren filas, así que el orden da igual.
 */
function knownCollation(bytes: Uint8Array): Buffer {
  const b = Buffer.from(bytes);
  const from = "COLLATE unicase";
  for (let i = b.indexOf(from); i >= 0; i = b.indexOf(from, i + from.length)) b.write("COLLATE NOCASE ", i, "latin1");
  return b;
}

/** Abre una base ajena en solo lectura. Solo se dejan leer tablas de verdad: una vista podría esconder una consulta sin fin. */
export function readDb<T>(bytes: Uint8Array, fn: (db: DatabaseSync, has: (table: string) => boolean) => T): Promise<T> {
  return inTemp(async (file) => {
    await writeFile(/* turbopackIgnore: true */ file, knownCollation(bytes), { mode: 0o600 });
    const db = new (sqlite().DatabaseSync)(file, { readOnly: true, allowExtension: false });
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON;");
      const tables = new Set(
        (db.prepare("SELECT name, type, sql FROM sqlite_master LIMIT 500").all() as Array<{ name: string; type: string; sql: string | null }>)
          .filter((r) => r.type === "table" && /^\s*create\s+table\b/i.test(r.sql ?? "") && !/\bgenerated\b/i.test(r.sql ?? ""))
          .map((r) => r.name),
      );
      return fn(db, (t) => tables.has(t));
    } finally {
      db.close();
    }
  });
}

export function buildDb(fn: (db: DatabaseSync) => void): Promise<Buffer> {
  return inTemp(async (file) => {
    const db = new (sqlite().DatabaseSync)(file);
    try {
      db.exec("PRAGMA journal_mode=OFF; BEGIN");
      fn(db);
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    return readFile(/* turbopackIgnore: true */ file);
  });
}
