// v3.15 · Consentimiento de salud: sin él no se guarda nada, la app no lo anota sola, y retirarlo borra la salud de esa cuenta y de ninguna otra.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { needsHealthConsent } from "@/lib/request-context";
import { testStamp } from "@/test/stamp";

let uid = "";
vi.mock("@/auth", () => ({ auth: async () => (uid ? { user: { id: uid, role: "ATHLETE" } } : null) }));
vi.mock("@/lib/auth/current", () => ({ currentSession: async () => (uid ? { user: { id: uid, role: "ATHLETE" } } : null) }));

describe("qué rutas lo piden (puro)", () => {
  it("todo lo que guarda bajo salud, también lo que aún no existe; borrar y leer, nunca", () => {
    for (const p of ["/api/recovery", "/api/recovery/injuries", "/api/recovery/algo-nuevo", "/api/health/cycle", "/api/nutrition/allergies", "/api/nutrition/sweat", "/api/training/sessions/x/pain"]) {
      expect(needsHealthConsent("POST", p), p).toBe(true);
      expect(needsHealthConsent("PATCH", p), p).toBe(true);
      expect(needsHealthConsent("DELETE", p), p).toBe(false);
      expect(needsHealthConsent("GET", p), p).toBe(false);
    }
    for (const p of ["/api/recovery/physio", "/api/recovery/physio/x", "/api/training/sessions", "/api/training/sessions/x/close", "/api/nutrition/entries", "/api/healthy"]) expect(needsHealthConsent("POST", p), p).toBe(false);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("consentimiento de salud (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./health-consent");
  const t = testStamp();
  const U: Record<string, string> = {};
  const day = new Date(Date.UTC(2026, 9, 5));
  const req = (path: string, method: string, body?: unknown) => new NextRequest(`http://localhost:3000${path}`, { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const recovery = async (body: object) => (await import("@/app/api/recovery/route")).POST(req("/api/recovery", "POST", body), {} as never);
  const session = async (body: object) => (await import("@/app/api/training/sessions/route")).POST(req("/api/training/sessions", "POST", { date: "2026-10-05", type: "MIXED", status: "COMPLETED", durationSec: 3600, sessionRpe: 5, ...body }), {} as never);
  const consent = async (method: "GET" | "POST" | "DELETE", body?: unknown) => (await import("@/app/api/account/health-consent/route"))[method](req("/api/account/health-consent", method, body), {} as never);

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./health-consent");
    const { TERMS_VERSION } = await import("@/lib/auth/constants");
    for (const k of ["a", "b"]) U[k] = (await prisma.user.create({ data: { email: `hc-${k}-${t}@test.dev`, passwordHash: "x", consents: { create: { purpose: "TERMS", version: TERMS_VERSION, granted: true } } } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("sin consentimiento: 403 con su código, nada guardado y nada anotado; entrenar sin molestias sí se puede", async () => {
    uid = U.a;
    const r = await recovery({ date: "2026-10-05", sleepHours: 8 });
    expect(r.status).toBe(403);
    expect((await r.json()).details).toMatchObject({ code: "health_consent" });
    expect(await prisma.recoveryMetrics.count({ where: { userId: U.a } })).toBe(0);
    expect((await session({ feelings: [{ area: "KNEE", pain: 3 }] })).status).toBe(403);
    expect((await session({})).status).toBe(201);
    expect(await prisma.consent.count({ where: { userId: U.a, purpose: "HEALTH" } })).toBe(0);
  });

  it("un «concedido» con el texto antiguo no vale; el vigente sí, y hay que mandar su versión", async () => {
    uid = U.a;
    await prisma.consent.create({ data: { userId: U.a, purpose: "HEALTH", version: "2026-10", granted: true } });
    expect((await recovery({ date: "2026-10-05", sleepHours: 8 })).status).toBe(403);
    expect((await consent("POST", { accept: true, version: "2026-10" })).status).toBe(400);
    expect((await consent("POST", { accept: false, version: "x" })).status).toBe(400);
    const { version } = await (await consent("GET")).json();
    expect((await consent("POST", { accept: true, version })).status).toBe(200);
    expect((await recovery({ date: "2026-10-05", sleepHours: 8 })).status).toBe(200);
    expect((await session({ feelings: [{ area: "KNEE", pain: 3 }] })).status).toBe(201);
  });

  it("retirarlo borra toda la salud propia, deja entrenos y no toca a otra cuenta", async () => {
    for (const userId of [U.a, U.b]) {
      await prisma.recoveryMetrics.upsert({ where: { userId_date: { userId, date: day } }, create: { userId, date: day, sleepHours: 7 }, update: {} });
      const inj = await prisma.injury.create({ data: { userId, area: "KNEE", pain: 4, startedOn: day } });
      await prisma.injuryPhoto.create({ data: { userId, injuryId: inj.id, path: "x/y", mime: "image/png", takenOn: day } });
      await prisma.cycleProfile.create({ data: { userId, data: "v1:x" } });
      await prisma.allergyProfile.create({ data: { userId, data: "v1:x" } });
      await prisma.wellbeingLog.create({ data: { userId, date: day, data: "v1:x" } });
      await prisma.athleteRule.createMany({ data: [{ userId, key: "p", kind: "zone-pain", params: {} }, { userId, key: "l", kind: "throw-cap-week", params: {} }] });
      await prisma.trashItem.create({ data: { userId, kind: "SESSION", label: "x", data: { title: "x", feelings: [{ area: "KNEE", pain: 9 }] } } });
    }
    await svc.grantHealthConsent(U.b);
    uid = U.a;
    expect((await consent("DELETE", { confirm: "no" })).status).toBe(400);
    expect((await consent("DELETE", { confirm: "BORRAR" })).status).toBe(200);
    const count = async (userId: string) => Promise.all([prisma.recoveryMetrics, prisma.injury, prisma.injuryPhoto, prisma.cycleProfile, prisma.allergyProfile, prisma.wellbeingLog].map((m) => (m as unknown as { count(a: object): Promise<number> }).count({ where: { userId } })));
    expect(await count(U.a)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await count(U.b)).toEqual([1, 1, 1, 1, 1, 1]);
    expect((await prisma.athleteRule.findMany({ where: { userId: U.a } })).map((r) => r.key)).toEqual(["l"]);
    const mine = await prisma.trainingSession.findMany({ where: { userId: U.a } });
    expect(mine).toHaveLength(2);
    expect(mine.every((s) => s.feelings === null)).toBe(true);
    expect(JSON.stringify(await prisma.trashItem.findFirst({ where: { userId: U.a } }))).not.toContain("KNEE");
    expect(await svc.hasHealthConsent(U.a)).toBe(false);
    expect(await svc.hasHealthConsent(U.b)).toBe(true);
    expect((await recovery({ date: "2026-10-06", sleepHours: 8 })).status).toBe(403);
    expect(await prisma.privacyRequest.count({ where: { userId: U.a, right: "ERASURE" } })).toBe(1);
  });

  it("toda tabla con salud cifrada está en el borrado", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/privacy/health-erase.ts", "utf8");
    const { HEALTH_TABLES } = await import("./health-tables");
    for (const m of HEALTH_TABLES) expect(src, m).toContain(`prisma.${m}.deleteMany`);
    // Lo cifrado que no es salud, con su motivo; una tabla cifrada nueva obliga a decidir
    const notHealth = ["user", "aiCredential", "safetyTrip", "stravaLink", "proClientNote", "receipt", "exercise" /* vídeos de técnica */, "trashItem" /* se le quitan las molestias */];
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const sealed = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter((x) => /\/\/.*cifrado|Sealed/.test(x[2]) && /^\s+userId /m.test(x[2])).map((x) => x[1][0].toLowerCase() + x[1].slice(1));
    expect(sealed.filter((m) => !HEALTH_TABLES.includes(m as never) && !notHealth.includes(m))).toEqual([]);
  });
});
