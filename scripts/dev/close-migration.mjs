// AT14 · Al cerrar una versión con migración: añade a prisma/closed-migrations.json el hash de las migraciones que aún
// no están. Nunca reescribe una entrada existente (si una cerrada cambió, lo dice src/test/migrations-closed.test.ts).
// Uso: node scripts/dev/close-migration.mjs [--dry-run]
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const file = path.join(root, "prisma/closed-migrations.json");
const hash = (f) => createHash("sha256").update(readFileSync(f, "utf8").replace(/\r\n/g, "\n")).digest("hex");
const json = JSON.parse(readFileSync(file, "utf8"));
const dirs = readdirSync(path.join(root, "prisma/migrations"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const added = [];
for (const d of dirs) {
  if (json.migrations[d]) continue;
  const entry = { sql: hash(path.join(root, "prisma/migrations", d, "migration.sql")) };
  const data = path.join(root, "prisma/data-migrations", `${d}.sql`);
  if (existsSync(data)) entry.data = hash(data);
  json.migrations[d] = entry;
  added.push(d);
}
if (!added.length) console.log("Nada que cerrar: todas las migraciones ya están en prisma/closed-migrations.json.");
else if (process.argv.includes("--dry-run")) console.log(`Se cerrarían: ${added.join(", ")}`);
else {
  writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
  console.log(`Cerradas: ${added.join(", ")}`);
}
