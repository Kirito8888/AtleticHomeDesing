// v3.28 · Compartir un vídeo con la entrenadora, con BD real: nunca por defecto, uno a uno, consentimiento, revocable al momento y
// aislamiento de todos los actores (otra atleta, sin vínculo, vínculo pendiente o revocado, staff de su club, ADMIN y dueña de otro vídeo).
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

type Role = "ATHLETE" | "COACH" | "ADMIN";
let current: { id: string; role: Role } = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const mp4 = (n: number) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(n - 12, 7)]);
async function* once(b: Buffer) {
  yield new Uint8Array(b);
}

describe.skipIf(!process.env.DATABASE_URL)("vídeo compartido con la entrenadora (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let videos: typeof import("./throw-video-service");
  let svc: typeof import("./throw-video-share-service");
  let dir: string, sessionId: string, orgId: string, version: string;
  let attempts: string[];
  const U: Record<string, string> = {};
  const saved = { ...process.env };
  const ROLES: Record<string, Role> = { me: "ATHLETE", other: "ATHLETE", coach: "COACH", coach2: "COACH", none: "COACH", pending: "COACH", revoked: "COACH", club: "COACH", admin: "ADMIN" };
  const who = (k: string) => ({ id: U[k], role: ROLES[k] });
  const add = async (i = 0) => (await videos.addThrowVideo(U.me, attempts[i], once(mp4(2000)), { bytes: 2000, durationMs: 4000 })).id;
  const share = async (videoId: string, coach = "coach") => {
    await svc.shareVideo(U.me, videoId, U[coach]);
    return (await prisma.throwVideoShare.findUniqueOrThrow({ where: { videoId_coachId: { videoId, coachId: U[coach] } } })).id;
  };
  const denied = async (k: string, shareId: string) => {
    const c = who(k);
    await expect(svc.readSharedVideo(c, shareId), `${k} lee`).rejects.toMatchObject({ status: 404 });
    await expect(svc.sharedVideo(c, shareId), `${k} abre`).rejects.toMatchObject({ status: 404 });
    await expect(svc.sharedComments(c, shareId), `${k} lee comentarios`).rejects.toMatchObject({ status: 404 });
    await expect(svc.addVideoComment(c, shareId, { body: "x", atMs: null }), `${k} comenta`).rejects.toMatchObject({ status: 404 });
    expect(await svc.sharedVideos(c), `${k} lista`).toEqual([]);
  };
  const consent = async () => (await prisma.consent.findFirst({ where: { userId: U.me, purpose: "COACH_VIDEO" }, orderBy: { createdAt: "desc" } }))?.granted ?? null;
  const req = (url: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => new NextRequest(`http://localhost:3000${url}`, { method, headers: { "content-type": "application/json", origin: "http://localhost:3000", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "atlenza-share-"));
    Object.assign(process.env, { UPLOAD_DIR: dir, DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"), LIFEOS_NO_WEATHER: "1", AUTH_URL: "http://localhost:3000" });
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    [videos, svc] = await Promise.all([import("./throw-video-service"), import("./throw-video-share-service")]);
    version = (await import("@/lib/privacy/service")).CONSENT_TEXT.COACH_VIDEO.version;
    const t = testStamp();
    for (const [k, role] of Object.entries(ROLES)) U[k] = (await prisma.user.create({ data: { email: `tvs-${k}-${t}@test.dev`, name: `N-${k}`, role, passwordHash: "x", athleteProfile: { create: {} } } })).id;
    for (const [k, status] of [["coach", "ACTIVE"], ["coach2", "ACTIVE"], ["pending", "PENDING"], ["revoked", "REVOKED"]] as const) await prisma.coachAthlete.create({ data: { coachId: U[k], athleteId: U.me, status, canPlan: true, scopes: ["LOAD", "SESSIONS", "RECOVERY", "PLANNING", "REPORTS", "NUTRITION"] } });
    orgId = (await prisma.organization.create({ data: { name: `Club ${t}`, members: { create: [{ userId: U.club, role: "ADMIN", status: "ACTIVE" }, { userId: U.me, role: "ATHLETE", status: "ACTIVE", canPlan: true, scopes: ["LOAD", "SESSIONS", "RECOVERY", "PLANNING", "REPORTS", "NUTRITION"] }] } } })).id;
    const s = await (await import("./service")).createTrainingSession(U.me, null, { date: "2026-10-05", type: "TECHNICAL", status: "COMPLETED", sessionRpe: 6, durationSec: 3600, technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [50, 51, 52].map((markM) => ({ markM, isFoul: false, isMeasured: true })) } } as never);
    sessionId = s.id;
    attempts = (await prisma.technicalAttempt.findMany({ where: { technicalSession: { sessionId } }, orderBy: { order: "asc" } })).map((a) => a.id);
  });
  beforeEach(async () => {
    await prisma.throwVideo.deleteMany({ where: { userId: U.me } });
    await prisma.consent.deleteMany({ where: { userId: U.me } });
    await prisma.user.update({ where: { id: U.me }, data: { processingRestrictedAt: null } });
    await prisma.coachAthlete.updateMany({ where: { coachId: U.coach, athleteId: U.me }, data: { status: "ACTIVE" } });
  });
  afterAll(async () => {
    const { purgeUser } = await import("@/lib/account/service");
    await prisma.organization.delete({ where: { id: orgId } });
    for (const id of Object.values(U)) await purgeUser(id);
    process.env = saved;
    await rm(dir, { recursive: true, force: true });
  });

  it("nunca por defecto: con todos los permisos marcados, la entrenadora no ve ningún vídeo ni sabe que existe", async () => {
    const id = await add();
    expect(await prisma.throwVideoShare.count({ where: { videoId: id } })).toBe(0);
    await denied("coach", id); // tampoco con el id del propio vídeo
    expect((await videos.sessionVideos(U.me, sessionId))[0]).toMatchObject({ shares: [], comments: [] });
  });

  it("uno a uno: ve el elegido y no el otro; el identificador que recibe no sirve en las rutas de la dueña", async () => {
    const [a] = [await add(0), await add(1)];
    const s = await share(a);
    expect((await svc.readSharedVideo(who("coach"), s)).bytes.length).toBe(2000);
    const list = await svc.sharedVideos(who("coach"));
    expect(list.map((v) => v.id)).toEqual([s]);
    expect(list[0]).toMatchObject({ athlete: "N-me", event: "JAVELIN", date: "2026-10-05", comments: 0 });
    expect(JSON.stringify([list, await svc.sharedVideo(who("coach"), s)])).not.toMatch(new RegExp(`${a}|${sessionId}|measure|releaseS|markM|throws/`));
    await expect(videos.readThrowVideo(U.coach, a)).rejects.toMatchObject({ status: 404 });
    expect(await consent()).toBe(true);
    expect(await prisma.notificationLog.count({ where: { userId: U.coach, url: `/coach/videos/${s}` } })).toBe(1);
    await share(a); // repetir no duplica ni vuelve a avisar
    expect(await prisma.notificationLog.count({ where: { userId: U.coach, url: `/coach/videos/${s}` } })).toBe(1);
  });

  it("aislamiento: nadie más lo ve, ni con el identificador correcto", async () => {
    const s = await share(await add());
    for (const k of ["me", "other", "coach2", "none", "pending", "revoked", "club", "admin"]) await denied(k, s);
    // la misma persona con rol de atleta tampoco
    await expect(svc.readSharedVideo({ id: U.coach, role: "ATHLETE" }, s)).rejects.toMatchObject({ status: 404 });
  });

  it("solo con vínculo 1:1 activo: ni club, ni pendiente, ni revocado, ni ADMIN, ni otra atleta", async () => {
    const id = await add();
    for (const k of ["club", "none", "pending", "revoked", "admin", "other", "me"]) await expect(svc.shareVideo(U.me, id, U[k]), k).rejects.toMatchObject({ status: 404 });
    await expect(svc.shareVideo(U.other, id, U.coach)).rejects.toMatchObject({ status: 404 });
    await expect(svc.unshareVideo(U.other, id, U.coach)).rejects.toMatchObject({ status: 404 });
    expect((await svc.shareOptions(U.me)).coaches.map((c) => c.id).sort()).toEqual([U.coach, U.coach2].sort());
    expect(await prisma.throwVideoShare.count({ where: { videoId: id } })).toBe(0);
    expect(await consent()).toBeNull();
  });

  it("dejar de compartir corta en la siguiente petición; el consentimiento se retira con el último; volver a compartir da otro identificador", async () => {
    const [a, b] = [await add(0), await add(1)];
    const [sa, sb] = [await share(a), await share(b)];
    await svc.unshareVideo(U.me, a, U.coach);
    await expect(svc.readSharedVideo(who("coach"), sa)).rejects.toMatchObject({ status: 404 });
    expect((await svc.readSharedVideo(who("coach"), sb)).bytes.length).toBe(2000);
    expect(await consent()).toBe(true);
    expect(await svc.unshareAll(U.me)).toBe(1);
    await denied("coach", sb);
    expect(await consent()).toBe(false);
    const again = await share(a);
    expect(again).not.toBe(sa);
    await expect(svc.readSharedVideo(who("coach"), sa)).rejects.toMatchObject({ status: 404 });
  });

  it("sin el consentimiento concedido, una fila suelta no da acceso", async () => {
    const s = await share(await add());
    await prisma.consent.create({ data: { userId: U.me, purpose: "COACH_VIDEO", version, granted: false } });
    await denied("coach", s);
  });

  it("limitación del tratamiento (art. 18): corta el acceso, no deja compartir y sí dejar de compartir", async () => {
    const [a, b] = [await add(0), await add(1)];
    const s = await share(a);
    await prisma.user.update({ where: { id: U.me }, data: { processingRestrictedAt: new Date() } });
    await denied("coach", s);
    await expect(svc.shareVideo(U.me, b, U.coach)).rejects.toMatchObject({ status: 403 });
    await svc.unshareVideo(U.me, a, U.coach);
    expect(await prisma.throwVideoShare.count({ where: { videoId: a } })).toBe(0);
  });

  it("romper el vínculo (cualquiera de las dos) corta y no se reabre al volver a vincularse", async () => {
    const { PATCH } = await import("@/app/api/coach/links/[id]/route");
    const link = await prisma.coachAthlete.findUniqueOrThrow({ where: { coachId_athleteId: { coachId: U.coach, athleteId: U.me } } });
    const id = await add();
    for (const actor of ["me", "coach"]) {
      const s = await share(id);
      const s2 = await share(id, "coach2");
      current = who(actor);
      expect((await PATCH(req(`/api/coach/links/${link.id}`, "PATCH", { status: "REVOKED" }), ctx({ id: link.id }))).status).toBe(200);
      await denied("coach", s);
      expect((await svc.readSharedVideo(who("coach2"), s2)).bytes.length).toBe(2000); // la otra sigue igual
      await prisma.coachAthlete.update({ where: { id: link.id }, data: { status: "ACTIVE" } });
      await denied("coach", s);
    }
  });

  it("papelera: deja de verse y al deshacer no se vuelve a compartir sola; cambiar el vídeo tampoco hereda", async () => {
    const id = await add();
    const s = await share(id);
    const trash = await prisma.trashItem.create({ data: { userId: U.me, kind: "SESSION", label: "x", data: {} } });
    await prisma.$transaction((tx) => videos.trashSessionVideos(tx, U.me, sessionId, trash.id));
    await denied("coach", s);
    await videos.untrashVideos(U.me, trash.id);
    await denied("coach", s);
    await prisma.trashItem.delete({ where: { id: trash.id } });
    const s2 = await share(id);
    const other = await add(0); // mismo intento: sustituye
    expect(other).not.toBe(id);
    await denied("coach", s2);
  });

  it("comentarios: sin respuesta, con momento, avisa sin contar nada; la dueña los conserva al dejar de compartir y puede borrarlos", async () => {
    const id = await add();
    const s = await share(id);
    const s2 = await share(id, "coach2");
    await svc.addVideoComment(who("coach"), s, { body: "Codo más alto", atMs: 1200 });
    await svc.addVideoComment(who("coach2"), s2, { body: "Bien", atMs: null });
    await expect(svc.addVideoComment(who("coach"), s, { body: "x", atMs: 9000 })).rejects.toMatchObject({ status: 400 });
    expect((await svc.sharedComments(who("coach"), s)).map((c) => c.body)).toEqual(["Codo más alto"]); // no ve lo de la otra
    const log = await prisma.notificationLog.findFirstOrThrow({ where: { userId: U.me, title: "Comentario en tu vídeo" } });
    expect(JSON.stringify(log)).not.toMatch(/Codo/);
    const [c1, c2] = (await videos.sessionVideos(U.me, sessionId))[0].comments;
    expect(c1).toMatchObject({ body: "Codo más alto", atMs: 1200, author: "N-coach", mine: false });
    await expect(svc.deleteCommentAsAuthor(who("coach"), s, c2.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteCommentAsOwner(U.other, id, c1.id)).rejects.toMatchObject({ status: 404 });
    await svc.unshareVideo(U.me, id, U.coach);
    await expect(svc.deleteCommentAsAuthor(who("coach"), s, c1.id)).rejects.toMatchObject({ status: 404 });
    expect((await videos.sessionVideos(U.me, sessionId))[0].comments).toHaveLength(2);
    await svc.deleteCommentAsOwner(U.me, id, c1.id);
    expect((await videos.sessionVideos(U.me, sessionId))[0].comments.map((c) => c.body)).toEqual(["Bien"]);
  });

  it("dejar de compartir y comentar a la vez: o entra antes, o 404; nunca después", async () => {
    const id = await add();
    for (let i = 0; i < 5; i++) {
      const s = await share(id);
      const [r] = await Promise.allSettled([svc.addVideoComment(who("coach"), s, { body: `c${i}`, atMs: null }), svc.unshareVideo(U.me, id, U.coach)]);
      expect(await prisma.throwVideoComment.count({ where: { videoId: id, body: `c${i}` } })).toBe(r.status === "fulfilled" ? 1 : 0);
      await denied("coach", s);
    }
  });

  it("Strava: el vídeo de una sesión importada no dice su fecha ni su disciplina", async () => {
    const s = await share(await add());
    await prisma.trainingSession.update({ where: { id: sessionId }, data: { source: "STRAVA" } });
    expect(await svc.sharedVideo(who("coach"), s)).toMatchObject({ date: null, event: null });
    expect((await svc.sharedVideos(who("coach")))[0]).toMatchObject({ date: null, event: null });
    await prisma.trainingSession.update({ where: { id: sessionId }, data: { source: "MANUAL" } });
  });

  it("rutas: casilla y versión obligatorias; el vídeo solo sale por el visor, sin caché ni descarga; ajenas 404", async () => {
    const id = await add();
    const shares = await import("@/app/api/training/throw-videos/[id]/shares/route");
    const file = await import("@/app/api/coach/videos/[id]/route");
    const comments = await import("@/app/api/coach/videos/[id]/comments/route");
    const comment = await import("@/app/api/coach/videos/[id]/comments/[commentId]/route");
    const post = (body: unknown) => shares.POST(req(`/api/training/throw-videos/${id}/shares`, "POST", body), ctx({ id }));
    current = who("me");
    for (const body of [{ coachId: U.coach }, { coachId: U.coach, consent: false, version }, { coachId: U.coach, consent: true, version: "2020-01" }]) expect((await post(body)).status).toBe(400);
    expect(await prisma.throwVideoShare.count({ where: { videoId: id } })).toBe(0);
    expect((await post({ coachId: U.coach, consent: true, version })).status).toBe(200);
    const s = (await prisma.throwVideoShare.findFirstOrThrow({ where: { videoId: id } })).id;
    const PLAYER = { "x-atlenza-player": "1" };
    current = who("coach");
    expect((await file.GET(req(`/api/coach/videos/${s}`), ctx({ id: s }))).status).toBe(404); // dirección abierta a mano
    const ok = await file.GET(req(`/api/coach/videos/${s}`, "GET", undefined, PLAYER), ctx({ id: s }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(ok.headers.get("content-disposition")).toBe("inline");
    expect((await comments.POST(req(`/api/coach/videos/${s}/comments`, "POST", { body: "Bien", atMs: null }), ctx({ id: s }))).status).toBe(201);
    const c = (await prisma.throwVideoComment.findFirstOrThrow({ where: { videoId: id } })).id;
    for (const k of ["other", "none", "pending", "revoked", "club", "admin", "coach2", "me"]) {
      current = who(k);
      for (const url of [`/api/coach/videos/${s}`, `/api/coach/videos/${s}?athleteId=${U.me}`]) expect((await file.GET(req(url, "GET", undefined, PLAYER), ctx({ id: s }))).status, k).toBe(404);
      expect((await comments.GET(req(`/api/coach/videos/${s}/comments`), ctx({ id: s }))).status, k).toBe(404);
      expect((await comments.POST(req(`/api/coach/videos/${s}/comments`, "POST", { body: "x", atMs: null }), ctx({ id: s }))).status, k).toBe(404);
      expect((await comment.DELETE(req(`/api/coach/videos/${s}/comments/${c}`, "DELETE"), ctx({ id: s, commentId: c }))).status, k).toBe(404);
    }
    expect(await prisma.throwVideoComment.count({ where: { videoId: id } })).toBe(1);
    const { DELETE } = await import("@/app/api/training/throw-videos/shares/route");
    current = who("other");
    expect(await (await DELETE(req("/api/training/throw-videos/shares", "DELETE"), ctx({}))).json()).toEqual({ removed: 0 });
    current = who("me");
    expect(await (await DELETE(req("/api/training/throw-videos/shares", "DELETE"), ctx({}))).json()).toEqual({ removed: 1 });
    current = who("coach");
    expect((await file.GET(req(`/api/coach/videos/${s}`, "GET", undefined, PLAYER), ctx({ id: s }))).status).toBe(404);
  });

  it("exportación: la dueña ve con quién lo compartió; la entrenadora solo lo que escribió; borrar una cuenta se lleva lo suyo", async () => {
    const id = await add();
    await svc.addVideoComment(who("coach"), await share(id), { body: "Bloqueo firme", atMs: 500 });
    const mine = (await videos.exportThrowVideos(U.me)).find((v) => v.id === id)!;
    expect(mine.shares).toMatchObject([{ coachId: U.coach }]);
    expect(mine.comments).toMatchObject([{ atMs: 500 }]);
    const theirs = await svc.exportWrittenVideoComments(U.coach);
    expect(theirs).toMatchObject([{ body: "Bloqueo firme" }]);
    expect(JSON.stringify(theirs)).not.toContain(id);
    const temp = await prisma.user.create({ data: { email: `tvs-temp-${testStamp()}@test.dev`, role: "COACH" } });
    await prisma.throwVideoShare.create({ data: { videoId: id, coachId: temp.id } });
    await prisma.user.delete({ where: { id: temp.id } });
    expect(await prisma.throwVideoShare.count({ where: { videoId: id } })).toBe(1);
  });
});
