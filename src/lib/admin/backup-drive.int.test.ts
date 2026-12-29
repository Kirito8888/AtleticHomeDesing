// v3.19 · Copias a Google Drive contra un Google simulado con HTTP de verdad (el 308 de las subidas por partes no se puede fiar a un mock).
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current = { id: "", role: "ADMIN" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

type F = { id: string; name: string; parent?: string; mimeType?: string; body: Buffer };
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const NOW = new Date("2026-12-26T10:00:00Z");
const g = { files: [] as F[], sessions: new Map<string, F & { total: number }>(), scope: SCOPE, revoked: false, corrupt: false, short: false, quota: false, seq: 0, puts: 0, verifier: "", revokes: 0 };
const read = async (req: IncomingMessage) => {
  const c: Buffer[] = [];
  for await (const x of req) c.push(x as Buffer);
  return Buffer.concat(c);
};
const meta = (f: F) => ({ id: f.id, name: f.name, size: String(f.body.length), md5Checksum: g.corrupt ? "0" : createHash("md5").update(f.body).digest("hex") });

const google = createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x");
  const body = await read(req);
  const out = (status: number, o?: unknown, h: Record<string, string> = {}) => res.writeHead(status, { "content-type": "application/json", ...h }).end(o === undefined ? "" : JSON.stringify(o));
  if (u.pathname === "/token") {
    const p = new URLSearchParams(body.toString());
    if (g.revoked) return out(400, { error: "invalid_grant" });
    g.verifier = p.get("code_verifier") ?? g.verifier;
    return out(200, { access_token: "acceso", scope: g.scope, ...(p.get("grant_type") === "authorization_code" ? { refresh_token: "renovacion" } : {}) });
  }
  if (u.pathname === "/revoke") return g.revokes++, out(200, {});
  if (req.headers.authorization !== "Bearer acceso" && !u.pathname.startsWith("/sesion/")) return out(401, {});
  if (u.pathname.endsWith("/about")) return out(200, { user: { emailAddress: "copias@test.dev" } });
  if (u.pathname.startsWith("/upload/")) {
    if (g.quota) return out(403, { error: { errors: [{ reason: "storageQuotaExceeded" }] } });
    const m = JSON.parse(body.toString());
    const id = `f${++g.seq}`;
    g.sessions.set(id, { id, name: m.name, parent: m.parents[0], body: Buffer.alloc(0), total: Number(req.headers["x-upload-content-length"]) });
    return out(200, undefined, { location: `https://www.googleapis.com/sesion/${id}` });
  }
  if (u.pathname.startsWith("/sesion/")) {
    g.puts++;
    const s = g.sessions.get(u.pathname.slice(8))!;
    const from = Number(/bytes (\d+)-/.exec(req.headers["content-range"]!)![1]);
    if (from !== s.body.length) return out(400, {});
    // Google puede quedarse solo con parte del trozo
    s.body = Buffer.concat([s.body, g.short ? body.subarray(0, 256 * 1024) : body]);
    g.short = false;
    if (s.body.length < s.total) return out(308, undefined, { range: `bytes=0-${s.body.length - 1}` });
    g.files.push(s);
    return out(200, meta(s));
  }
  if (req.method === "DELETE") {
    g.files = g.files.filter((f) => f.id !== u.pathname.split("/").at(-1));
    return res.writeHead(204).end();
  }
  if (req.method === "POST") {
    const f = { id: `d${++g.seq}`, body: Buffer.alloc(0), ...JSON.parse(body.toString()) } as F;
    g.files.push(f);
    return out(200, { id: f.id });
  }
  const parent = /^'([^']+)' in parents/.exec(u.searchParams.get("q")!)?.[1];
  return out(200, { files: g.files.filter((f) => (parent ? f.parent === parent : f.mimeType)).map(meta) });
});

describe.skipIf(!process.env.DATABASE_URL)("copias a Google Drive (BD real, Google simulado)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let lib: typeof import("./backup-drive");
  let server: Server;
  let fetcher: typeof fetch;
  let had: Awaited<ReturnType<typeof prisma.backupCloudLink.findMany>> = [];
  const dir = mkdtempSync(path.join(tmpdir(), "drive-"));
  const t = testStamp();
  const U: Record<string, string> = {};
  const KEYS = ["BACKUP_VIEW_DIR", "AUTH_URL", "AUTH_SECRET", "BACKUP_KEEP_DAYS", "BACKUP_KEEP_MONTHS"] as const;
  const before = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  const big = Buffer.alloc(9 * 1024 * 1024, "cifrado");
  const connect = async () => lib.connectDrive(U.admin, "codigo", lib.makeDriveState(U.admin), fetcher);
  const push = (now = NOW) => lib.pushBackups({ fetcher, now });
  const CLIENT = { clientId: "123-prueba.apps.googleusercontent.com", clientSecret: "secreto-de-prueba" };
  let hadClient: Awaited<ReturnType<typeof prisma.backupCloudClient.findMany>> = [];
  const names = () => g.files.filter((f) => !f.mimeType).map((f) => f.name).sort();

  beforeAll(async () => {
    Object.assign(process.env, { BACKUP_VIEW_DIR: dir, AUTH_URL: "https://atlenza.test", AUTH_SECRET: process.env.AUTH_SECRET || "x".repeat(40) });
    delete process.env.BACKUP_KEEP_DAYS;
    delete process.env.BACKUP_KEEP_MONTHS;
    prisma = (await import("@/lib/prisma")).prisma;
    lib = await import("./backup-drive");
    server = google.listen(0, "127.0.0.1");
    await new Promise((ok) => server.once("listening", ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    fetcher = ((url: string, init: RequestInit) => fetch(url.replace(/^https:\/\/(www|oauth2)\.googleapis\.com/, base), init)) as typeof fetch;
    const mk = async (k: string, role: "ADMIN" | "COACH", twofa: boolean) => (U[k] = (await prisma.user.create({ data: { email: `dr-${k}-${t}@test.dev`, role, passwordHash: "x", totpEnabledAt: twofa ? new Date() : null } })).id);
    await mk("admin", "ADMIN", true);
    await mk("weak", "ADMIN", false);
    await mk("coach", "COACH", true);
    had = await prisma.backupCloudLink.findMany();
    hadClient = await prisma.backupCloudClient.findMany();
    writeFileSync(path.join(dir, "db-2026-12-26_0330.dump.age"), "cifrado db 26");
    writeFileSync(path.join(dir, "uploads-2026-12-26_0330.tgz.age"), big);
    writeFileSync(path.join(dir, "db-2026-12-25_0330.dump.age"), "cifrado db 25");
    writeFileSync(path.join(dir, "month-db-2026-12-01_0330.dump.age"), "cifrado mes");
    writeFileSync(path.join(dir, "db-2026-11-20_0330.dump.age"), "caducada en local");
  });
  beforeEach(async () => {
    Object.assign(g, { files: [], scope: SCOPE, revoked: false, corrupt: false, short: false, quota: false, puts: 0, revokes: 0 });
    current = { id: U.admin, role: "ADMIN" };
    await prisma.backupCloudLink.deleteMany();
    await prisma.backupCloudClient.deleteMany();
    await lib.saveDriveClient(U.admin, CLIENT);
  });
  afterAll(async () => {
    server.close();
    for (const k of KEYS) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k];
    rmSync(dir, { recursive: true, force: true });
    await prisma.backupCloudLink.deleteMany();
    await prisma.backupCloudClient.deleteMany();
    if (hadClient.length) await prisma.backupCloudClient.createMany({ data: hadClient });
    if (had.length) await prisma.backupCloudLink.createMany({ data: had });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("pide solo drive.file, con PKCE, y el state no vale para otra persona ni pasados 10 minutos", async () => {
    const q = new URL(await lib.driveAuthorizeUrl(U.admin)).searchParams;
    expect(q.get("client_id")).toBe(CLIENT.clientId);
    expect(q.get("scope")).toBe(SCOPE);
    expect(q.get("redirect_uri")).toBe("https://atlenza.test/api/admin/backups/drive/callback");
    expect([q.get("access_type"), q.get("prompt")]).toEqual(["offline", "consent"]);
    const state = q.get("state")!;
    await lib.connectDrive(U.admin, "codigo", state, fetcher);
    expect(createHash("sha256").update(g.verifier).digest("base64url")).toBe(q.get("code_challenge"));
    expect(lib.checkDriveState(state, U.admin)).toBe(true);
    expect(lib.checkDriveState(state, U.weak)).toBe(false);
    expect(lib.checkDriveState(state, U.admin, Date.now() + 11 * 60_000)).toBe(false);
    expect(lib.checkDriveState(`${state}x`, U.admin)).toBe(false);
  });

  it("las claves se guardan desde el panel: secreto cifrado, nunca devuelto, y con Drive conectado no se cambia de cliente", async () => {
    const r = await import("@/app/api/admin/backups/drive/route");
    const put = (body: unknown) => r.PUT(new NextRequest("http://localhost:3000/x", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), {} as never);
    await prisma.backupCloudClient.deleteMany();
    expect(await lib.driveStatus()).toMatchObject({ configured: false, clientId: null, redirectUri: "https://atlenza.test/api/admin/backups/drive/callback" });
    await expect(lib.driveAuthorizeUrl(U.admin)).rejects.toMatchObject({ status: 409 });
    for (const bad of [{ ...CLIENT, clientId: "yo@gmail.com" }, { ...CLIENT, clientSecret: "corto" }, { ...CLIENT, clientSecret: "con espacios dentro" }]) expect((await put(bad)).status).toBe(400);
    const res = await put({ clientId: ` ${CLIENT.clientId} `, clientSecret: `${CLIENT.clientSecret}\n` });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ configured: true, clientId: CLIENT.clientId });
    expect(text).not.toContain(CLIENT.clientSecret);
    expect((await prisma.backupCloudClient.findFirstOrThrow()).secretSealed).not.toContain(CLIENT.clientSecret);
    await connect();
    expect((await put({ ...CLIENT, clientId: "456-otro.apps.googleusercontent.com" })).status).toBe(409);
    expect((await put({ ...CLIENT, clientSecret: "secreto-renovado" })).status).toBe(200); // mismo cliente, secreto nuevo
    expect((await lib.driveStatus()).connected).toBe(true);
  });

  it("guarda el token cifrado y no lo enseña; sin el permiso marcado no conecta", async () => {
    await connect();
    expect((await prisma.backupCloudLink.findFirstOrThrow()).tokenSealed).not.toContain("renovacion");
    const s = await lib.driveStatus();
    expect(s).toMatchObject({ configured: true, connected: true, account: "copias@test.dev", lastStamp: null });
    expect(JSON.stringify(s)).not.toMatch(/token|renovacion/i);
    await prisma.backupCloudLink.deleteMany();
    g.scope = "openid";
    await expect(connect()).rejects.toMatchObject({ status: 400 });
    expect(await prisma.backupCloudLink.count()).toBe(0);
  });

  it("sube por partes los mismos bytes, no lo caducado, y la segunda vez no repite", async () => {
    await connect();
    g.short = true; // el primer trozo de una de ellas se queda a medias
    expect(await push()).toEqual({ uploaded: 4, deleted: 0, stamp: "2026-12-26 03:30" });
    expect(names()).toEqual(["db-2026-12-25_0330.dump.age", "db-2026-12-26_0330.dump.age", "month-db-2026-12-01_0330.dump.age", "uploads-2026-12-26_0330.tgz.age"]);
    expect(g.files.find((f) => f.name.startsWith("uploads"))!.body.equals(big)).toBe(true);
    expect(g.puts).toBeGreaterThan(4);
    expect(await push()).toMatchObject({ uploaded: 0, deleted: 0 });
    expect(await lib.driveStatus()).toMatchObject({ lastStamp: "2026-12-26 03:30", lastError: null });
  });

  it("un trozo guardado a medias se reanuda donde dice Google", async () => {
    await connect();
    await push();
    g.files = g.files.filter((f) => !f.name.startsWith("uploads"));
    g.short = true;
    await push();
    expect(g.files.find((f) => f.name.startsWith("uploads"))!.body.equals(big)).toBe(true);
  });

  it("borra solo copias caducadas; ni ficheros ajenos ni las tres más nuevas", async () => {
    await connect();
    await push();
    const folder = g.files.find((f) => f.mimeType)!.id;
    for (const name of ["db-2026-11-01_0330.dump.age", "month-db-2025-01-01_0330.dump.age", "notas.txt"]) g.files.push({ id: `v${name}`, name, parent: folder, body: Buffer.from("x") });
    expect((await push()).deleted).toBe(2);
    expect(names()).toContain("notas.txt");
    expect(names().some((n) => n.includes("2026-11-01") || n.includes("2025"))).toBe(false);
  });

  it("si el servidor deja de tener copias recientes, falla y no borra nada en Drive", async () => {
    await connect();
    await push();
    const n = names();
    await expect(push(new Date("2028-06-01T10:00:00Z"))).rejects.toMatchObject({ status: 503 });
    expect(names()).toEqual(n);
  });

  it("una subida dañada se descarta, sin espacio lo dice y sin permiso pide reconectar", async () => {
    await connect();
    g.corrupt = true;
    await expect(push()).rejects.toThrow(/dañada/);
    expect(names()).toEqual([]);
    g.corrupt = false;
    g.quota = true;
    await expect(push()).rejects.toThrow(/espacio/);
    g.revoked = true;
    await expect(push()).rejects.toThrow(/vuelve a conectar/);
    expect(await lib.driveStatus()).toMatchObject({ connected: true, lastOkAt: null, lastError: expect.stringContaining("vuelve a conectar") });
    expect(await lib.runDriveJob(fetcher)).toBe(0); // el planificador no se rompe
  });

  it("avisa a las 48 h de lo que hay en Drive, no de cuándo se intentó", async () => {
    expect(await lib.driveAlert(NOW)).toBeNull();
    await connect();
    await push();
    expect(await lib.driveAlert(NOW)).toBeNull();
    await prisma.backupCloudLink.updateMany({ data: { lastRunAt: new Date("2026-12-29T00:00:00Z"), lastOkAt: new Date("2026-12-29T00:00:00Z") } });
    expect(await lib.driveAlert(new Date("2026-12-29T00:00:00Z"))).toMatch(/48 horas/);
  });

  it("desconectar retira el permiso, olvida el token y deja lo subido", async () => {
    await connect();
    await push();
    expect(await lib.disconnectDrive(U.admin, fetcher)).toEqual({ removed: true, revoked: true });
    expect(g.revokes).toBe(1);
    expect(await prisma.backupCloudLink.count()).toBe(0);
    expect(names()).toHaveLength(4);
    expect(await prisma.securityEvent.count({ where: { userId: U.admin, type: "BACKUP_CLOUD_UNLINKED" } })).toBe(1);
  });

  it("sin rol o sin segundo factor → 403 en las seis entradas", async () => {
    const r = await import("@/app/api/admin/backups/drive/route");
    const c = await import("@/app/api/admin/backups/drive/connect/route");
    const b = await import("@/app/api/admin/backups/drive/callback/route");
    const req = () => new NextRequest("http://localhost:3000/x");
    for (const [k, role] of [["coach", "COACH"], ["weak", "ADMIN"]] as const) {
      current = { id: U[k], role };
      for (const h of [r.GET, r.POST, r.PUT, r.DELETE, c.GET, b.GET]) expect((await h(req(), {} as never)).status).toBe(403);
    }
    current = { id: U.admin, role: "ADMIN" };
    expect((await b.GET(req(), {} as never)).headers.get("location")).toContain("/admin?drive=expired");
    expect((await r.POST(req(), {} as never)).status).toBe(409);
  });
});
