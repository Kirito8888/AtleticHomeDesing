// v3.14 · Copias descargables: formato exacto, ni rutas ni enlaces, solo administración con segundo factor, y constancia de cada descarga.
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current = { id: "", role: "ADMIN" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

describe.skipIf(!process.env.DATABASE_URL)("copias descargables (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let lib: typeof import("./backup-files");
  let list: typeof import("@/app/api/admin/backups/route");
  let one: typeof import("@/app/api/admin/backups/[file]/route");
  const t = testStamp();
  const U: Record<string, string> = {};
  const dir = mkdtempSync(path.join(tmpdir(), "copias-"));
  const before = process.env.BACKUP_VIEW_DIR;
  const get = (file: string) => one.GET(new NextRequest("http://localhost:3000/x"), { params: Promise.resolve({ file }) } as never);
  const all = () => list.GET(new NextRequest("http://localhost:3000/x"), {} as never);

  beforeAll(async () => {
    process.env.BACKUP_VIEW_DIR = dir;
    prisma = (await import("@/lib/prisma")).prisma;
    lib = await import("./backup-files");
    list = await import("@/app/api/admin/backups/route");
    one = await import("@/app/api/admin/backups/[file]/route");
    const mk = async (k: string, role: "ADMIN" | "COACH", twofa: boolean) => (U[k] = (await prisma.user.create({ data: { email: `bk-${k}-${t}@test.dev`, role, passwordHash: "x", totpEnabledAt: twofa ? new Date() : null } })).id);
    await mk("admin", "ADMIN", true);
    await mk("weak", "ADMIN", false);
    await mk("coach", "COACH", true);
    for (const f of ["db-2026-12-25_0330.dump.age", "uploads-2026-12-25_0330.tgz.age", "db-2026-12-26_0330.dump.age", "month-db-2026-12-01_0330.dump.age", "db-2026-12-26_0331.dump.age.part", ".known_hosts", "db-2026-12-26_0330.dump", "uploads-2026-12-26_0330.dump.age"]) writeFileSync(path.join(dir, f), `cifrado ${f}`);
    symlinkSync("/etc/hostname", path.join(dir, "db-2026-12-27_0330.dump.age"));
  });
  afterAll(async () => {
    process.env.BACKUP_VIEW_DIR = before;
    if (before === undefined) delete process.env.BACKUP_VIEW_DIR;
    rmSync(dir, { recursive: true, force: true });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("lista solo las copias terminadas, la más nueva primero", async () => {
    current = { id: U.admin, role: "ADMIN" };
    const r = await (await all()).json();
    expect(r.readable).toBe(true);
    expect(r.files.map((f: { name: string }) => f.name)).toEqual(["db-2026-12-26_0330.dump.age", "db-2026-12-25_0330.dump.age", "uploads-2026-12-25_0330.tgz.age", "month-db-2026-12-01_0330.dump.age"]);
    expect(r.files[0]).toMatchObject({ kind: "db", stamp: "2026-12-26 03:30", monthly: false });
  });

  it("descarga los bytes tal cual y lo deja anotado", async () => {
    current = { id: U.admin, role: "ADMIN" };
    const r = await get("uploads-2026-12-25_0330.tgz.age");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="uploads-2026-12-25_0330.tgz.age"');
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(await r.text()).toBe("cifrado uploads-2026-12-25_0330.tgz.age");
    expect(await prisma.securityEvent.count({ where: { userId: U.admin, type: "DATA_EXPORTED", detail: { contains: "uploads-2026-12-25" } } })).toBe(1);
    expect((await lib.listBackups()).lastDownloadAt).not.toBeNull();
  });

  it("nombres raros, rutas, enlaces, a medias o inexistentes → 404 sin anotar nada", async () => {
    current = { id: U.admin, role: "ADMIN" };
    const n = await prisma.securityEvent.count({ where: { userId: U.admin } });
    for (const f of ["../../etc/passwd", "..%2f.env.production", ".known_hosts", "db-2026-12-26_0330.dump", "db-2026-12-26_0331.dump.age.part", "db-2026-12-27_0330.dump.age", "uploads-2026-12-26_0330.dump.age", "db-2020-01-01_0000.dump.age", "db-2026-12-26_0330.dump.age\n"]) expect((await get(f)).status, f).toBe(404);
    expect(await prisma.securityEvent.count({ where: { userId: U.admin } })).toBe(n);
  });

  it("sin rol o sin segundo factor → 403", async () => {
    for (const [k, role] of [["coach", "COACH"], ["weak", "ADMIN"]] as const) {
      current = { id: U[k], role };
      expect((await all()).status).toBe(403);
      expect((await get("db-2026-12-26_0330.dump.age")).status).toBe(403);
    }
  });

  it("sin carpeta lo dice, no falla", async () => {
    process.env.BACKUP_VIEW_DIR = path.join(dir, "no-existe");
    expect(await lib.listBackups()).toMatchObject({ readable: false, files: [] });
    process.env.BACKUP_VIEW_DIR = dir;
  });
});
