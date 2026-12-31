// v3.16 V1 · Vídeos de lanzamientos con BD real: cifrado en disco, cupo con subidas a la vez, solo la dueña, editar sin
// perderlo ni cambiarlo de intento, papelera, exportación, rotación de claves, fichero ausente y borrado de la cuenta.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const MB = 1024 * 1024;
const mp4 = (n: number, fill = 7) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(n - 12, fill)]);
async function* chunks(b: Buffer, size = 64 * 1024 + 3) {
  for (let i = 0; i < b.length; i += size) yield new Uint8Array(b.subarray(i, i + size));
}

describe.skipIf(!HAS_DB)("vídeos de lanzamientos (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./throw-video-service");
  let training: typeof import("./service");
  let trash: typeof import("@/lib/account/trash");
  let me: string, other: string, coach: string, dir: string;
  const saved = { ...process.env };

  const body = (attempts: Array<Record<string, unknown>>, extra = {}) => ({ date: "2026-10-05", type: "TECHNICAL", status: "COMPLETED", sessionRpe: 6, durationSec: 3600, technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: attempts.map((a) => ({ isFoul: false, isMeasured: true, ...a })) }, ...extra }) as never;
  const attemptsOf = (sessionId: string) => prisma.technicalAttempt.findMany({ where: { technicalSession: { sessionId } }, orderBy: { order: "asc" } });
  const mkSession = async (marks: number[], user = me) => {
    const s = await training.createTrainingSession(user, null, body(marks.map((markM) => ({ markM }))));
    return { id: s.id, attempts: await attemptsOf(s.id) };
  };
  const add = (attemptId: string, buf = mp4(2000), user = me) => svc.addThrowVideo(user, attemptId, chunks(buf), { bytes: buf.length, durationMs: 4000 });
  const disk = async () => (await readdir(path.join(dir, me, "throws")).catch(() => [])).length;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "atlenza-throws-"));
    Object.assign(process.env, { UPLOAD_DIR: dir, DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"), LIFEOS_NO_WEATHER: "1", AUTH_URL: "http://localhost:3000" });
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    [svc, training, trash] = await Promise.all([import("./throw-video-service"), import("./service"), import("@/lib/account/trash")]);
    const t = testStamp();
    const mk = async (k: string, role: "ATHLETE" | "COACH" = "ATHLETE") => (await prisma.user.create({ data: { email: `tv-${k}-${t}@test.dev`, name: k, role, athleteProfile: { create: {} } } })).id;
    [me, other, coach] = [await mk("me"), await mk("other"), await mk("coach", "COACH")];
    await prisma.coachAthlete.create({ data: { coachId: coach, athleteId: me, status: "ACTIVE", canPlan: true, scopes: ["LOAD", "SESSIONS", "RECOVERY", "PLANNING", "REPORTS"] } });
  });
  afterAll(async () => {
    const { purgeUser } = await import("@/lib/account/service");
    for (const id of [me, other, coach]) if (await prisma.user.count({ where: { id } })) await purgeUser(id);
    process.env = saved;
    await rm(dir, { recursive: true, force: true });
  });

  it("se guarda cifrado, se lee igual y uno por intento: cambiarlo borra el anterior", async () => {
    const s = await mkSession([50, 51]);
    const buf = Buffer.concat([mp4(1000), randomBytes(3 * MB)]);
    const { id } = await add(s.attempts[0].id, buf);
    const row = await prisma.throwVideo.findUniqueOrThrow({ where: { id } });
    const blob = await readFile(path.join(dir, me, row.path));
    expect(blob.length).toBe(buf.length + 28);
    expect(blob.includes(Buffer.from("ftyp"))).toBe(false);
    expect(Buffer.compare((await svc.readThrowVideo(me, id)).bytes, buf)).toBe(0);
    // el lector normal (rotación, exportar) entiende el mismo formato
    const { readSealed } = await import("@/lib/files/sealed-files");
    expect(Buffer.compare(await readSealed(me, row.path), buf)).toBe(0);
    const second = await add(s.attempts[0].id);
    expect(await svc.sessionVideos(me, s.id)).toEqual([{ id: second.id, attemptId: s.attempts[0].id, bytes: 2000, durationMs: 4000, available: true, releaseS: null, captureFps: null, measure: null, shares: [], comments: [] }]);
    expect(await disk()).toBe(1);
    await expect(svc.readThrowVideo(me, id)).rejects.toMatchObject({ status: 404 });
    await svc.deleteThrowVideo(me, second.id);
    expect(await disk()).toBe(0);
  });

  it("rechaza lo que no es MP4, lo que pasa de lo anunciado, lo cortado a medias y más de 60 MB, sin dejar rastro", async () => {
    const s = await mkSession([50]);
    const a = s.attempts[0].id;
    await expect(add(a, Buffer.alloc(500, 1))).rejects.toMatchObject({ status: 415 });
    await expect(add(a, Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from("ftypqt  "), Buffer.alloc(500)]))).rejects.toMatchObject({ status: 415 });
    await expect(svc.addThrowVideo(me, a, chunks(mp4(5000)), { bytes: 4000, durationMs: 1 })).rejects.toMatchObject({ status: 413 });
    await expect(svc.addThrowVideo(me, a, chunks(mp4(3000)), { bytes: 4000, durationMs: 1 })).rejects.toMatchObject({ status: 400 });
    await expect(svc.addThrowVideo(me, a, chunks(mp4(100)), { bytes: 60 * MB + 1, durationMs: 1 })).rejects.toMatchObject({ status: 413 });
    expect(await prisma.throwVideo.count({ where: { userId: me } })).toBe(0);
    expect(await disk()).toBe(0);
    const planned = await training.createTrainingSession(me, null, body([{ markM: 1 }], { status: "PLANNED" }));
    await expect(add((await attemptsOf(planned.id))[0].id)).rejects.toMatchObject({ status: 409 });
  });

  it("1 GB por persona: de varias subidas a la vez solo entran las que caben; la papelera cuenta", async () => {
    const s = await mkSession([1, 2, 3, 4]);
    const filler = await prisma.throwVideo.create({ data: { userId: me, sessionId: s.id, path: "throws/relleno.enc", mime: "video/mp4", bytes: 1024 * MB - 5000, durationMs: 1, readyAt: new Date() } });
    const r = await Promise.allSettled(s.attempts.map((a) => add(a.id)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(2); // 2 × 2000 ≤ 5000
    for (const x of r) if (x.status === "rejected") expect(x.reason).toMatchObject({ status: 409, message: expect.stringMatching(/No queda sitio/) });
    expect((await svc.videoUsage(me)).usedBytes).toBe(1024 * MB - 1000);
    // cambiar un vídeo por otro del mismo tamaño cabe: el que se sustituye no cuenta dos veces
    const taken = (await svc.sessionVideos(me, s.id)).find((v) => v.attemptId)!;
    await add(taken.attemptId!);
    await trash.trashSession(me, s.id);
    expect(await svc.videoUsage(me)).toMatchObject({ usedBytes: 1024 * MB - 1000, trashBytes: 1024 * MB - 1000 });
    const s2 = await mkSession([9]);
    await expect(add(s2.attempts[0].id)).rejects.toThrow(/papelera/);
    // al vaciar la papelera (8 días) se borran filas y ficheros. Se envejece lo propio en vez de adelantar el reloj: la
    // limpieza recorre todas las cuentas y se llevaría la papelera de los tests que corren a la vez
    await prisma.trashItem.updateMany({ where: { userId: me }, data: { deletedAt: new Date(Date.now() - 8 * 864e5) } });
    await trash.purgeTrash();
    expect(await prisma.throwVideo.count({ where: { userId: me } })).toBe(0);
    expect(await disk()).toBe(0);
    expect(await prisma.throwVideo.count({ where: { id: filler.id } })).toBe(0);
  });

  it("editar la sesión: el vídeo sigue en su intento aunque cambien marcas, orden o número de intentos", async () => {
    const s = await mkSession([50, 51, 52]);
    const [a, b, c] = s.attempts.map((x) => x.id);
    const v = await add(b);
    // se quita el primero, se cuela uno nuevo delante y se reordena: B va ahora el tercero
    await training.updateTrainingSession(me, s.id, body([{ markM: 60 }, { id: c, markM: 52 }, { id: b, markM: 51.5 }]));
    const after = await attemptsOf(s.id);
    expect(after.map((x) => x.id === b)).toEqual([false, false, true]);
    expect(after[2].markM).toBe(51.5);
    expect(after.some((x) => x.id === a)).toBe(false);
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ id: v.id, attemptId: b, available: true }]);
  });

  it("si su intento desaparece, o llega sin id, queda «sin intento» (nunca en otro) y se puede asignar", async () => {
    const s = await mkSession([50, 51]);
    const [a, b] = s.attempts.map((x) => x.id);
    const v = await add(a);
    await training.updateTrainingSession(me, s.id, body([{ id: b, markM: 51 }]));
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ id: v.id, attemptId: null, available: true }]);
    await svc.assignThrowVideo(me, v.id, b);
    // cliente antiguo o entrenadora sin ids: mismo número de intentos, pero no se adivina
    await training.updateTrainingSession(me, s.id, body([{ markM: 51 }]));
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ id: v.id, attemptId: null }]);
    // la sesión deja de tener técnica: el vídeo sigue ahí
    await training.updateTrainingSession(me, s.id, { date: "2026-10-05", type: "STRENGTH", status: "COMPLETED", durationSec: 60 } as never);
    expect(await svc.sessionVideos(me, s.id)).toHaveLength(1);
  });

  it("ids ajenos o repetidos no se aceptan: ni roban el intento de otra persona ni rompen el guardado", async () => {
    const mine = await mkSession([50]);
    const theirs = await mkSession([70], other);
    const v = await add(theirs.attempts[0].id, mp4(2000), other);
    const id = mine.attempts[0].id;
    await training.updateTrainingSession(me, mine.id, body([{ id: theirs.attempts[0].id, markM: 1 }, { id, markM: 2 }, { id, markM: 3 }]));
    const after = await attemptsOf(mine.id);
    expect(after.map((x) => x.id === id)).toEqual([false, true, false]);
    expect(after.some((x) => x.id === theirs.attempts[0].id)).toBe(false);
    expect(await svc.sessionVideos(other, theirs.id)).toMatchObject([{ id: v.id, attemptId: theirs.attempts[0].id }]);
    // al crear, un id no se respeta nunca
    const s = await training.createTrainingSession(me, null, body([{ id: "elegido-por-mi", markM: 1 }]));
    expect((await attemptsOf(s.id))[0].id).not.toBe("elegido-por-mi");
    await expect(svc.assignThrowVideo(other, v.id, id)).rejects.toMatchObject({ status: 404 });
  });

  it("subir y editar a la vez: el vídeo acaba en su intento o suelto, nunca en otro", async () => {
    const s = await mkSession([50, 51]);
    const [a, b] = s.attempts.map((x) => x.id);
    for (let i = 0; i < 5; i++) await Promise.all([add(a), training.updateTrainingSession(me, s.id, body([{ id: b, markM: 51 }, { id: a, markM: 50 + i }]))]);
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ attemptId: a }]);
  });

  it("si el intento se quita mientras sube, no se guarda nada", async () => {
    const s = await mkSession([50, 51]);
    const [a, b] = s.attempts.map((x) => x.id);
    const before = await disk();
    async function* slow() {
      yield new Uint8Array(mp4(1000));
      await training.updateTrainingSession(me, s.id, body([{ id: b, markM: 51 }]));
      yield new Uint8Array(1000);
    }
    await expect(svc.addThrowVideo(me, a, slow(), { bytes: 2000, durationMs: 1 })).rejects.toMatchObject({ status: 404 });
    expect(await svc.sessionVideos(me, s.id)).toEqual([]);
    expect(await disk()).toBe(before);
  });

  it("papelera: con la sesión desaparece de la vista y al deshacer vuelve a su intento", async () => {
    const s = await mkSession([50, 51, 52]);
    const v = await add(s.attempts[1].id);
    const { id: tid } = await trash.trashSession(me, s.id);
    await expect(svc.readThrowVideo(me, v.id)).rejects.toMatchObject({ status: 404 });
    await trash.restoreTrash(me, tid);
    expect((await attemptsOf(s.id)).map((x) => x.id)).toEqual(s.attempts.map((x) => x.id));
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ id: v.id, attemptId: s.attempts[1].id, available: true }]);
  });

  it("rutas: otra atleta, su entrenadora (con todos los permisos) y ?athleteId → 404; la entrenadora no se entera de que hay vídeo", async () => {
    const list = await import("@/app/api/training/throw-videos/route");
    const one = await import("@/app/api/training/throw-videos/[id]/route");
    const session = await import("@/app/api/training/sessions/[id]/route");
    const s = await mkSession([50]);
    const v = await add(s.attempts[0].id);
    const req = (url: string, method = "GET", payload?: Buffer, type = "video/mp4") => new NextRequest(new URL(url, "http://localhost:3000"), { method, headers: { origin: "http://localhost:3000", "content-type": type, ...(payload ? { "content-length": String(payload.length) } : {}) }, body: payload ? new Uint8Array(payload) : undefined });
    const ctx = { params: Promise.resolve({ id: v.id }) } as never;
    for (const who of [{ id: other, role: "ATHLETE" }, { id: coach, role: "COACH" }]) {
      current = who;
      for (const q of ["", `?athleteId=${me}`]) {
        const url = `/api/training/throw-videos/${v.id}${q}`;
        expect((await one.GET(req(url), ctx)).status).toBe(404);
        expect((await one.DELETE(req(url, "DELETE"), ctx)).status).toBe(404);
        expect((await one.PATCH(req(url, "PATCH", Buffer.from(JSON.stringify({ attemptId: s.attempts[0].id })), "application/json"), ctx)).status).toBe(404);
        expect((await list.POST(req(`/api/training/throw-videos?attemptId=${s.attempts[0].id}&durationMs=10${q.replace("?", "&")}`, "POST", mp4(100)), {} as never)).status).toBe(404);
      }
      expect((await list.GET(req(`/api/training/throw-videos?athleteId=${me}`), {} as never)).status).toBe(404);
    }
    const seen = await session.GET(req(`/api/training/sessions/${s.id}?athleteId=${me}`), { params: Promise.resolve({ id: s.id }) } as never);
    expect(seen.status).toBe(200);
    const text = await seen.text();
    expect(text).not.toContain(v.id);
    expect(text).not.toMatch(/throws\//);

    current = { id: me, role: "ATHLETE" };
    const ok = await one.GET(req(`/api/training/throw-videos/${v.id}`), ctx);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toMatch(/no-store/);
    expect((await ok.arrayBuffer()).byteLength).toBe(2000);
    expect((await list.POST(req(`/api/training/throw-videos?attemptId=${s.attempts[0].id}&durationMs=10`, "POST", mp4(100)), {} as never)).status).toBe(201);
    expect((await list.POST(req(`/api/training/throw-videos?attemptId=${s.attempts[0].id}&durationMs=10`, "POST", mp4(100), "text/html"), {} as never)).status).toBe(415);
  });

  it("v3.17 V2: suelta y fps solo de un vídeo propio y dentro del vídeo; salen en la lista y en la exportación", async () => {
    const s = await mkSession([61.5]);
    const { id } = await add(s.attempts[0].id);
    await expect(svc.markThrowVideo(other, id, { releaseS: 1, captureFps: 240 })).rejects.toMatchObject({ status: 404 });
    await expect(svc.markThrowVideo(coach, id, { releaseS: 1, captureFps: 240 })).rejects.toMatchObject({ status: 404 });
    await expect(svc.markThrowVideo(me, id, { releaseS: 9, captureFps: 240 })).rejects.toMatchObject({ status: 400 });
    await svc.markThrowVideo(me, id, { releaseS: 1.5, captureFps: 240 });
    expect((await svc.comparableVideos(me)).find((v) => v.id === id)).toMatchObject({ markM: 61.5, weightG: 800, kind: "FULL", releaseS: 1.5, captureFps: 240 });
    expect((await svc.comparableVideos(other)).map((v) => v.id)).not.toContain(id);
    expect((await svc.exportThrowVideos(me)).find((v) => v.id === id)).toMatchObject({ releaseS: 1.5, captureFps: 240 });
    await svc.deleteThrowVideo(me, id);
  });

  it("v3.18 V3: medidas solo de un vídeo propio y dentro de él; se releen iguales, se exportan, siguen al editar, van a la papelera y se borran con el vídeo", async () => {
    const one = await import("@/app/api/training/throw-videos/[id]/route");
    const { emptyMeasure } = await import("./throw-video-measure");
    const s = await mkSession([61.5]);
    const v = await add(s.attempts[0].id);
    const measure = { ...emptyMeasure(1920, 1080), points: [{ t: 1.0041666666666667, x: 0.123456789012, y: 0.5 }], horizon: { t: 1, a: { x: 0.1, y: 0.9 }, b: { x: 0.9, y: 0.91 } }, shapes: [{ kind: "line" as const, t: 0.5, pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }] };
    const patch = async (who: string, role: string, payload: unknown, q = "") => {
      current = { id: who, role };
      const req = new NextRequest(new URL(`/api/training/throw-videos/${v.id}${q}`, "http://localhost:3000"), { method: "PATCH", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: JSON.stringify(payload) } as never);
      return (await one.PATCH(req, { params: Promise.resolve({ id: v.id }) } as never)).status;
    };
    for (const [who, role] of [[other, "ATHLETE"], [coach, "COACH"]]) for (const q of ["", `?athleteId=${me}`]) for (const body of [{ measure }, { measure: null }]) expect(await patch(who, role, body, q)).toBe(404);
    expect(await patch(me, "ATHLETE", { measure })).toBe(200);
    // inválidas: no cambian lo guardado
    for (const bad of [{ measure: { ...measure, angle: 35 } }, { measure: { ...measure, points: [{ t: 1, x: 2, y: 0 }] } }, { measure: { ...measure, points: [{ t: 90, x: 0, y: 0 }] } }, { measure, releaseS: 1 }, {}]) expect(await patch(me, "ATHLETE", bad)).toBe(400);
    const read = async () => (await svc.sessionVideos(me, s.id))[0]?.measure;
    expect(await read()).toEqual(measure);
    for (const id of [other, coach]) expect(await svc.sessionVideos(id, s.id)).toEqual([]);
    const { exportAccount } = await import("@/lib/account/service");
    const exported = async (id: string) => JSON.stringify(await exportAccount(id, { modules: ["training"], sensitive: false } as never));
    expect(await exported(me)).toContain("0.123456789012");
    expect(await exported(other)).not.toContain("0.123456789012");
    // editar la sesión y la papelera no las tocan
    await training.updateTrainingSession(me, s.id, body([{ id: s.attempts[0].id, markM: 62 }]));
    const { id: tid } = await trash.trashSession(me, s.id);
    expect(await patch(me, "ATHLETE", { measure: null })).toBe(404);
    await trash.restoreTrash(me, tid);
    expect(await read()).toEqual(measure);
    // algo guardado con otra forma no rompe la página
    await prisma.throwVideo.update({ where: { id: v.id }, data: { measure: { v: 99 } } });
    expect(await read()).toBeNull();
    expect(await patch(me, "ATHLETE", { measure })).toBe(200);
    // otro vídeo en el mismo intento empieza sin medidas
    await add(s.attempts[0].id);
    expect(await read()).toBeNull();
    expect(await prisma.throwVideo.count({ where: { id: v.id } })).toBe(0);
    await trash.trashSession(me, s.id);
  });

  it("si falta el fichero (copia restaurada): «no disponible» sin error, y la revisión de integridad no da aviso por él", async () => {
    const { checkIntegrity } = await import("@/lib/admin/ops");
    const s = await mkSession([50]);
    const v = await add(s.attempts[0].id);
    const before = await checkIntegrity();
    await rm(path.join(dir, me, (await prisma.throwVideo.findUniqueOrThrow({ where: { id: v.id } })).path));
    expect(await svc.sessionVideos(me, s.id)).toMatchObject([{ id: v.id, available: false }]);
    await expect(svc.readThrowVideo(me, v.id)).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/no disponible/) });
    const after = await checkIntegrity();
    expect(after.missingFiles).toBe(before.missingFiles);
    expect(after.missingVideos).toBe(before.missingVideos + 1);
    expect(after.orphanFiles).toBe(before.orphanFiles);
    await svc.deleteThrowVideo(me, v.id); // y se puede quitar
  });

  it("importar un plan no retira una sesión con vídeo; la limpieza diaria solo borra lo suelto de verdad", async () => {
    const s = await mkSession([50]);
    const v = await add(s.attempts[0].id);
    await prisma.throwVideo.update({ where: { id: v.id }, data: { createdAt: new Date(Date.now() - 9 * 864e5) } });
    await svc.purgeOrphanThrowVideos();
    expect(await svc.sessionVideos(me, s.id)).toHaveLength(1);
    await prisma.trainingSession.delete({ where: { id: s.id } });
    await svc.purgeOrphanThrowVideos();
    expect(await prisma.throwVideo.count({ where: { id: v.id } })).toBe(0);
  });

  it("exportación con los datos del clip (sin la ruta), rotación de claves y borrado de la cuenta con sus ficheros", async () => {
    const { exportAccount, purgeUser } = await import("@/lib/account/service");
    const s = await mkSession([50]);
    const v = await add(s.attempts[0].id);
    const out = JSON.stringify(await exportAccount(me, { modules: ["training"], sensitive: false } as never));
    expect(out).toContain(`"throwVideos"`);
    expect(out).toContain(v.id);
    expect(out).not.toMatch(/throws\//);

    const old = process.env.DATA_ENCRYPTION_KEY!;
    process.env.DATA_ENCRYPTION_KEY_PREVIOUS = old;
    process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    vi.resetModules();
    const fresh = await import("./throw-video-service");
    expect((await fresh.readThrowVideo(me, v.id)).bytes.length).toBe(2000); // con la anterior
    const { rotateThrowVideos } = await import("@/lib/security/rotate");
    expect((await rotateThrowVideos()).rotated).toBeGreaterThanOrEqual(1);
    delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
    vi.resetModules();
    expect((await (await import("./throw-video-service")).readThrowVideo(me, v.id)).bytes.length).toBe(2000); // ya sin ella

    await purgeUser(me);
    expect(await prisma.throwVideo.count({ where: { userId: me } })).toBe(0);
    expect(existsSync(path.join(dir, me))).toBe(false);
  });
});
