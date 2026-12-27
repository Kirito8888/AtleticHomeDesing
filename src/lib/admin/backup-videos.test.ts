// v3.16 V1 · Ejecuta `deploy/backup/backup.sh` de verdad (Postgres y age simulados, tar real): los vídeos de lanzamientos no
// entran en la copia de ficheros, ni en la diaria ni en la mensual; las fotos sí. En la CI lo repite el job Docker con la
// imagen real. Las copias previas a actualizar (`update.sh`) y las del host (`backup-lifeos.sh`) solo vuelcan la BD.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

let root: string;
const stub = (name: string, script: string) => {
  const f = path.join(root, "bin", name);
  writeFileSync(f, `#!/bin/sh\n${script}\n`);
  chmodSync(f, 0o755);
};
const run = () =>
  spawnSync("sh", ["deploy/backup/backup.sh"], { encoding: "utf8", env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, BACKUP_AGE_RECIPIENT: "age1prueba", BACKUP_DIR: `${root}/out`, UPLOADS_DIR: `${root}/up`, PGDATABASE: "x", BACKUP_REMOTE: "" } });
const listing = (prefix: string) => execFileSync("tar", ["tzf", path.join(root, "out", readdirSync(path.join(root, "out")).find((f) => f.startsWith(prefix))!)], { encoding: "utf8" });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "atlenza-backup-"));
  for (const d of ["bin", "up/ana/throws", "up/ana/progress", "up/eva/throws"]) mkdirSync(path.join(root, d), { recursive: true });
  for (const f of ["ana/throws/a.mp4.enc", "ana/progress/foto.jpg.enc", "eva/throws/b.mp4.enc"]) writeFileSync(path.join(root, "up", f), "x");
  stub("pg_dump", 'while [ $# -gt 0 ]; do [ "$1" = -f ] && echo volcado > "$2"; shift; done');
  for (const c of ["createdb", "dropdb", "pg_restore"]) stub(c, "exit 0");
  stub("psql", "echo 1");
  stub("age", 'o=""; i=""; while [ $# -gt 0 ]; do case "$1" in -r) shift ;; -o) o=$2; shift ;; *) i=$1 ;; esac; shift; done; if [ -n "$i" ]; then cat "$i" > "$o"; else cat > "$o"; fi');
  // siempre día 1: también hace la mensual
  stub("date", 'case "$1" in +%d) echo 01 ;; *) echo 2026-12-01_0330 ;; esac');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("copias sin vídeos", () => {
  it("la diaria y la mensual llevan las fotos y ningún vídeo", () => {
    const r = run();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    for (const p of ["uploads-", "month-uploads-"]) {
      expect(listing(p)).toContain("ana/progress/foto.jpg.enc");
      expect(listing(p)).not.toMatch(/throws/);
    }
  });

  it("si el tar no excluyera los vídeos, la copia falla en vez de guardarlos", () => {
    const real = execFileSync("sh", ["-c", "command -v tar"], { encoding: "utf8" }).trim();
    stub("tar", `for a in "$@"; do shift; case "$a" in --exclude=*) ;; *) set -- "$@" "$a" ;; esac; done; exec ${real} "$@"`);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/lleva vídeos/);
    expect(existsSync(path.join(root, "out")) && readdirSync(path.join(root, "out")).some((f) => f.includes("uploads"))).toBe(false);
  });

  it("update.sh y backup-lifeos.sh no copian la carpeta de ficheros", () => {
    for (const f of ["scripts/update.sh", "scripts/ops/backup-lifeos.sh"]) expect(readFileSync(f, "utf8"), f).not.toMatch(/uploads/i);
  });
});
