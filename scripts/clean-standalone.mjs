// v3.15.1 · Tras `next build`: deja en .next/standalone solo lo que se ejecuta (server.js, package.json, .next, node_modules y las licencias).
// El trazado del arranque (`instrumentation`) copia el proyecto entero y Next no permite excluirlo (`outputFileTracingExcludes` solo vale
// para rutas): sin esto, el código fuente viaja en la imagen de producción.
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(import.meta.dirname, "../.next/standalone");
const KEEP = new Set(["server.js", "package.json", ".next", "node_modules", "LICENSE", "NOTICE"]);
if (existsSync(dir)) {
  const extra = readdirSync(dir).filter((f) => !KEEP.has(f));
  for (const f of extra) rmSync(path.join(dir, f), { recursive: true, force: true });
  if (extra.length) console.log(`standalone: fuera ${extra.join(", ")}`);
}
