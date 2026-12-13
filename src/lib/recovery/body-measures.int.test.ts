// v3.8 AT7a · Domingo con BD real (datos sintéticos): medidas cifradas (nada en claro), paso idempotente de las tomas
// antiguas en claro a cifradas, fotos de progreso cifradas con topes de Ajustes, otra cuenta y entrenadora 404 y
// exportación solo con `sensitive=1`.
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { NextRequest } from "next/server";

import { testStamp } from "@/test/stamp";

vi.mock("server-only", () => ({}));
const session: { current: { id: string; role: "ATHLETE" | "COACH" } | null } = { current: null };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => session.current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const MARK = "MARCA-SINTETICA-FOTO";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(MARK)]);

describe.skipIf(!HAS_DB)("domingo: medidas y fotos cifradas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./body-measures-service");
  const t = testStamp();
  const saved = { ...process.env };
  let dir: string;
  let a: string;
  let b: string;
  let coach: string;
  let day: string;
  let photoId: string;

  const req = (url: string, m = "GET") => new NextRequest(new URL(url, "http://localhost:3000"), { method: m, headers: { origin: "http://localhost:3000" } });
  async function as<T>(who: { id: string; role: "ATHLETE" | "COACH" }, fn: () => Promise<T>) {
    session.current = who;
    try {
      return await fn();
    } finally {
      session.current = null;
    }
  }

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "atlenza-domingo-"));
    process.env.DATA_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
    process.env.UPLOAD_DIR = dir;
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    process.env.AUTH_URL = "http://localhost:3000";
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./body-measures-service");
    const { toIsoDay, today } = await import("@/lib/dates");
    day = toIsoDay(today());
    a = (await prisma.user.create({ data: { email: `dom-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `dom-b-${t}@test.dev` } })).id;
    coach = (await prisma.user.create({ data: { email: `dom-c-${t}@test.dev`, role: "COACH" } })).id;
    // la entrenadora tiene el vínculo más amplio posible (con recuperación y su consentimiento) y aun así no ve el domingo
    await prisma.coachAthlete.create({ data: { coachId: coach, athleteId: a, status: "ACTIVE", scopes: ["SESSIONS", "LOAD", "RECOVERY"] } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
    await rm(dir, { recursive: true, force: true });
    process.env = saved;
  });

  it("una toma nueva se guarda cifrada: `data` en null y ni claves ni cifras en claro", async () => {
    await svc.createMeasure(a, { date: day, girths: { cintura: 68.5, muslo: 55.25 }, skinfolds: { triceps: 11.75 } });
    const raw = await prisma.$queryRaw<Array<{ data: unknown; sealed: string | null }>>`select data, sealed from "BodyMeasure" where "userId" = ${a}`;
    expect(raw).toHaveLength(1);
    expect(raw[0].data).toBeNull();
    expect(raw[0].sealed).toBeTruthy();
    expect(JSON.stringify(raw)).not.toMatch(/cintura|muslo|triceps|68\.5|55\.25|11\.75/);
    expect((await svc.listMeasures(a))[0]).toMatchObject({ date: day, girths: { cintura: 68.5, muslo: 55.25 }, skinfolds: { triceps: 11.75 } });
  });

  it("las tomas antiguas en claro se cifran una sola vez (idempotente) y se leen igual", async () => {
    const legacy = await prisma.bodyMeasure.create({ data: { userId: b, date: new Date("2026-11-01T00:00:00Z"), data: { girths: { cadera: 91.25 }, skinfolds: {} } } });
    expect(await svc.sealLegacyBodyMeasures(b)).toBe(1);
    expect(await svc.sealLegacyBodyMeasures(b)).toBe(0);
    const raw = await prisma.$queryRaw<Array<{ data: unknown; sealed: string | null }>>`select data, sealed from "BodyMeasure" where id = ${legacy.id}`;
    expect(raw[0].data).toBeNull();
    expect(raw[0].sealed).not.toMatch(/cadera|91\.25/);
    expect(await svc.listMeasures(b)).toEqual([{ id: legacy.id, date: "2026-11-01", girths: { cadera: 91.25 }, skinfolds: {} }]);
    // sin filtro de usuaria (planificador): nada queda en claro en toda la tabla de estas cuentas
    await svc.sealLegacyBodyMeasures();
    expect(await prisma.bodyMeasure.count({ where: { userId: { in: [a, b] }, sealed: null } })).toBe(0);
  });

  it("foto de progreso cifrada en disco, al domingo de su semana, con topes de Ajustes", async () => {
    const { sundayOf } = await import("./body-measures");
    const r = await svc.addProgressPhoto(a, JPEG, day);
    photoId = r.id;
    expect(r.sunday).toBe(sundayOf(day));
    const row = await prisma.progressPhoto.findUniqueOrThrow({ where: { id: photoId } });
    const disk = await readFile(path.join(dir, a, row.path));
    expect(disk.includes(Buffer.from(MARK))).toBe(false);
    expect((await svc.readProgressPhoto(a, photoId)).bytes.equals(JPEG)).toBe(true);
    // tope por domingo (Ajustes): 1 → la segunda da 409
    await prisma.athleteProfile.upsert({ where: { userId: a }, create: { userId: a, prefs: { progressPhotos: { maxMb: 0.5, perSunday: 1 } } }, update: { prefs: { progressPhotos: { maxMb: 0.5, perSunday: 1 } } } });
    await expect(svc.addProgressPhoto(a, JPEG, day)).rejects.toMatchObject({ status: 409 });
    // tamaño (0,5 MB) → 413; algo que no es imagen → 415
    await prisma.athleteProfile.update({ where: { userId: a }, data: { prefs: { progressPhotos: { maxMb: 0.5, perSunday: 6 } } } });
    await expect(svc.addProgressPhoto(a, Buffer.concat([JPEG, Buffer.alloc(600 * 1024)]), day)).rejects.toMatchObject({ status: 413 });
    await expect(svc.addProgressPhoto(a, Buffer.from("%PDF-1.4 sintético"), day)).rejects.toMatchObject({ status: 415 });
  });

  it("otra cuenta: 404 en servicio y rutas; nada cambia", async () => {
    const [m] = await svc.listMeasures(a);
    await expect(svc.readProgressPhoto(b, photoId)).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteProgressPhoto(b, photoId)).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteMeasure(b, m.id!)).rejects.toMatchObject({ status: 404 });
    const bodyId = await import("@/app/api/recovery/body/[id]/route");
    const photo = await import("@/app/api/recovery/progress-photos/[id]/route");
    await as({ id: b, role: "ATHLETE" }, async () => {
      expect((await bodyId.DELETE(req(`/api/recovery/body/${m.id}`, "DELETE") as never, { params: Promise.resolve({ id: m.id! }) })).status).toBe(404);
      expect((await photo.GET(req(`/api/recovery/progress-photos/${photoId}`) as never, { params: Promise.resolve({ id: photoId }) })).status).toBe(404);
      expect((await photo.DELETE(req(`/api/recovery/progress-photos/${photoId}`, "DELETE") as never, { params: Promise.resolve({ id: photoId }) })).status).toBe(404);
    });
    expect(await prisma.bodyMeasure.count({ where: { id: m.id } })).toBe(1);
    expect(await prisma.progressPhoto.count({ where: { id: photoId } })).toBe(1);
  });

  it("entrenadora (aun con vínculo y RECOVERY): 404 en medidas, lista de fotos y foto", async () => {
    await prisma.consent.create({ data: { userId: a, purpose: "COACH_RECOVERY", version: "test", granted: true } });
    const body = await import("@/app/api/recovery/body/route");
    const photos = await import("@/app/api/recovery/progress-photos/route");
    const photo = await import("@/app/api/recovery/progress-photos/[id]/route");
    await as({ id: coach, role: "COACH" }, async () => {
      expect((await body.GET(req(`/api/recovery/body?athleteId=${a}`) as never, undefined as never)).status).toBe(404);
      expect((await photos.GET(req(`/api/recovery/progress-photos?athleteId=${a}`) as never, undefined as never)).status).toBe(404);
      expect((await photo.GET(req(`/api/recovery/progress-photos/${photoId}?athleteId=${a}`) as never, { params: Promise.resolve({ id: photoId }) })).status).toBe(404);
    });
    // la dueña sí
    await as({ id: a, role: "ATHLETE" }, async () => {
      const res = await body.GET(req("/api/recovery/body") as never, undefined as never);
      expect(res.status).toBe(200);
      expect(JSON.stringify(await res.json())).toMatch(/68\.5/);
    });
  });

  it("exportación: sin `sensitive=1` no aparecen ni la clave ni los valores; con él, descifrados", async () => {
    const { exportAccount } = await import("@/lib/account/service");
    const { shapeExport } = await import("@/lib/account/export-modules");
    const plain = shapeExport((await exportAccount(a, { modules: ["recovery"], sensitive: false })) as Record<string, unknown>, { modules: ["recovery"], sensitive: false });
    const txt = JSON.stringify(plain);
    expect(txt).not.toMatch(/"bodyMeasures"|"progressPhotos":\[|"sunday"|68\.5|cintura/); // `prefs.progressPhotos` (los topes) sí puede salir
    const full = shapeExport((await exportAccount(a, { modules: ["recovery"], sensitive: true })) as Record<string, unknown>, { modules: ["recovery"], sensitive: true }) as unknown as {
      recovery: { bodyMeasures: Array<{ girths: Record<string, number> }>; progressPhotos: Array<{ sunday: string }> };
    };
    expect(full.recovery.bodyMeasures[0].girths.cintura).toBe(68.5);
    expect(full.recovery.progressPhotos).toHaveLength(1);
  });

  it("restauración: vuelve a cifrar (también el formato antiguo con `data`)", async () => {
    const n = await svc.restoreMeasures(b, [{ date: "2026-10-04", girths: { gemelo: 36.5 } }, { date: "2026-10-11", data: { girths: { brazo: 30.25 }, skinfolds: {} } }, { date: "no-es-fecha" }]);
    expect(n).toBe(2);
    const raw = await prisma.$queryRaw<Array<{ data: unknown; sealed: string | null }>>`select data, sealed from "BodyMeasure" where "userId" = ${b}`;
    expect(raw.every((r) => r.data === null && r.sealed)).toBe(true);
    expect(JSON.stringify(raw)).not.toMatch(/36\.5|30\.25|gemelo|brazo/);
  });
});
