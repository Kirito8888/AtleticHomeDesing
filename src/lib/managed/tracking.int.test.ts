// Integración con BD real (v3.12 E6): la entrenadora anota lo que hizo una atleta sin cuenta.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "COACH" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

describe.skipIf(!process.env.DATABASE_URL)("E6 · seguimiento de fichas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let dates: typeof import("@/lib/dates");
  let track: typeof import("./tracking-service");
  let sess: typeof import("@/app/api/coach/athletes/[id]/sessions/[sessionId]/route");
  let marks: typeof import("@/app/api/coach/athletes/[id]/marks/route");
  let mark: typeof import("@/app/api/coach/athletes/[id]/marks/[markId]/route");
  let tests: typeof import("@/app/api/coach/athletes/[id]/tests/route");
  const t = testStamp();
  const U: Record<string, string> = {};
  const req = (method: string, body?: unknown) => new NextRequest("http://localhost:3000/x", { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string, role: "ATHLETE" | "COACH" | "ADMIN" = "COACH") => void (current = { id: U[k], role });
  const ficha = async (alias: string) => (await (await import("./service")).createManagedAthlete({ id: U.owner, role: "COACH" }, { alias, category: "Sub-18", consent: true })).userId;
  const session = (userId: string, offset: number, x: object = {}) => prisma.trainingSession.create({ data: { userId, date: dates.addDays(dates.today(), offset), type: "STRENGTH", status: "PLANNED", title: "E6", durationSec: 3600, ...x } });
  const patch = (id: string, sessionId: string, body: unknown) => sess.PATCH(req("PATCH", body), ctx({ id, sessionId }));

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    dates = await import("@/lib/dates");
    track = await import("./tracking-service");
    sess = await import("@/app/api/coach/athletes/[id]/sessions/[sessionId]/route");
    marks = await import("@/app/api/coach/athletes/[id]/marks/route");
    mark = await import("@/app/api/coach/athletes/[id]/marks/[markId]/route");
    tests = await import("@/app/api/coach/athletes/[id]/tests/route");
    for (const k of ["owner", "other"]) U[k] = (await prisma.user.create({ data: { email: `e6-${k}-${t}@test.dev`, role: "COACH", passwordHash: "x" } })).id;
    U.ath = (await prisma.user.create({ data: { email: `e6-ath-${t}@test.dev`, name: "E6 Cuenta", passwordHash: "x" } })).id;
    await prisma.coachAthlete.create({ data: { coachId: U.owner, athleteId: U.ath, status: "ACTIVE", scopes: ["LOAD", "SESSIONS", "PLANNING"], canPlan: true } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { managedById: { in: Object.values(U) } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("hecha en un toque y RPE en el segundo: conserva el detalle, calcula la carga y el PMC; deshacer lo devuelve al plan", async () => {
    const id = await ficha("E6 Hecha");
    as("owner");
    const ex = await prisma.exercise.create({ data: { userId: U.owner, name: `E6-${t}` } });
    const s = await session(id, -1, { notes: "nota previa", strength: { create: { sets: { create: [{ exerciseId: ex.id, order: 1, setIndex: 1, reps: 5, weightKg: 60 }] } } } });
    const m = await prisma.planMeso.create({ data: { userId: id, code: "P1", name: "P", startDate: s.date, endDate: s.date, intro: [], weeks: [], variants: [], source: "MANUAL", status: "ACTIVE" } });
    await prisma.planDay.create({ data: { userId: id, mesoId: m.id, key: "k", code: "S1", date: s.date, title: "E6", type: "STRENGTH", durationMin: 60, sessionId: s.id, content: [] } });
    expect((await patch(id, s.id, { status: "COMPLETED" })).status).toBe(200);
    expect(await prisma.trainingSession.findUnique({ where: { id: s.id } })).toMatchObject({ status: "COMPLETED", sessionRpe: null, notes: "nota previa", closedAt: null });
    expect((await patch(id, s.id, { rpe: 6 })).status).toBe(200);
    const done = await prisma.trainingSession.findUniqueOrThrow({ where: { id: s.id }, include: { strength: { include: { sets: true } } } });
    expect(done).toMatchObject({ status: "COMPLETED", sessionRpe: 6, durationSec: 3600, tssMethod: "SRPE" });
    expect(done.tss).toBeGreaterThan(0);
    expect(done.strength?.sets).toHaveLength(1); // no se borra y recrea
    const d = await track.fichaTracking(id);
    expect(d.load.current!.ctl).toBeGreaterThan(0);
    expect(d.compliance.total.pct).toBe(100);
    expect(JSON.stringify(d)).not.toMatch(/readiness|hrv|sleep/i);
    // duración y nota corregidas; luego «no hecha»: sin RPE ni carga, y vuelve la duración del plan
    expect((await patch(id, s.id, { status: "COMPLETED", rpe: 7.5, durationMin: 45, note: " corta " })).status).toBe(200);
    expect(await prisma.trainingSession.findUnique({ where: { id: s.id } })).toMatchObject({ sessionRpe: 7.5, durationSec: 2700, notes: "corta" });
    await prisma.personalRecord.create({ data: { userId: id, kind: "ONE_RM", value: 70, achievedOn: s.date, sessionId: s.id } });
    expect((await patch(id, s.id, { status: "SKIPPED" })).status).toBe(200);
    expect(await prisma.trainingSession.findUnique({ where: { id: s.id } })).toMatchObject({ status: "SKIPPED", sessionRpe: null, tss: null, tssMethod: null, durationSec: 3600, notes: "corta" });
    expect(await prisma.personalRecord.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.dailyLoad.count({ where: { userId: id } })).toBe(0);
    expect((await patch(id, s.id, { status: "PLANNED", note: null })).status).toBe(200);
    expect(await prisma.trainingSession.findUnique({ where: { id: s.id } })).toMatchObject({ status: "PLANNED", notes: null });
  });

  it("rechaza el futuro, el RPE sin sesión hecha y cualquier campo de salud", async () => {
    const id = await ficha("E6 Rechaza");
    as("owner");
    const past = await session(id, 0);
    const future = await session(id, 1);
    for (const status of ["COMPLETED", "SKIPPED"]) expect((await patch(id, future.id, { status })).status).toBe(400);
    expect((await patch(id, past.id, { rpe: 5 })).status).toBe(400);
    expect((await patch(id, past.id, { status: "SKIPPED", rpe: 5 })).status).toBe(400);
    for (const bad of [{ rpe: 11 }, { rpe: 0 }, { durationMin: 0 }, { feelings: [{ area: "KNEE", pain: 3 }] }, { pain: 2 }, {}]) expect((await patch(id, past.id, { ...bad })).status, JSON.stringify(bad)).toBe(400);
    expect(await prisma.trainingSession.count({ where: { userId: id, status: "PLANNED" } })).toBe(2);
  });

  it("marcas y tests: se anotan y se borran; ni futuros ni con notas; la marca de una sesión no se borra aquí", async () => {
    const id = await ficha("E6 Marcas");
    as("owner");
    const day = dates.toIsoDay(dates.today());
    const r = await marks.POST(req("POST", { kind: "TECHNICAL_MARK", event: "DISCUS", implementWeightG: 1000, value: 38.5, date: day, competition: true }), ctx({ id }));
    expect(r.status).toBe(201);
    const { id: markId } = await r.json();
    expect((await marks.POST(req("POST", { kind: "TRACK_TIME", distanceM: 200, value: 26.31, date: day }), ctx({ id }))).status).toBe(201);
    const future = dates.toIsoDay(dates.addDays(dates.today(), 1));
    expect((await marks.POST(req("POST", { kind: "TRACK_TIME", distanceM: 200, value: 26, date: future }), ctx({ id }))).status).toBe(400);
    expect((await tests.POST(req("POST", { test: "cmj", value: 33, date: day }), ctx({ id }))).status).toBe(201);
    expect((await tests.POST(req("POST", { test: "cmj", value: 33, date: day, notes: "le duele" }), ctx({ id }))).status).toBe(400);
    const s = await session(id, -1, { status: "COMPLETED" });
    const own = await prisma.personalRecord.create({ data: { userId: id, kind: "TECHNICAL_MARK", technicalEvent: "DISCUS", implementWeightG: 1000, value: 37, achievedOn: s.date, sessionId: s.id } });
    expect((await mark.DELETE(req("DELETE"), ctx({ id, markId: own.id }))).status).toBe(404);
    const d = await track.fichaTracking(id);
    expect(d.marks.find((g) => g.label.startsWith("Disco"))).toMatchObject({ best: { id: markId }, rows: [{ competition: true }, { fromSession: true }] });
    expect(d.tests[0]).toMatchObject({ testKey: "cmj", last: { value: 33 } });
    expect((await mark.DELETE(req("DELETE"), ctx({ id, markId }))).status).toBe(200);
  });

  it("otra entrenadora, una atleta y una atleta CON cuenta → 404; archivada y art. 18 → 403; una sesión de otra ficha → 404", async () => {
    const id = await ficha("E6 Ajena");
    const s = await session(id, -1);
    const accountS = await session(U.ath, -1);
    for (const [who, role] of [["other", "COACH"], ["other", "ADMIN"], ["ath", "ATHLETE"]] as const) {
      as(who, role);
      expect((await patch(id, s.id, { status: "COMPLETED" })).status).toBe(404);
    }
    as("owner");
    expect((await patch(U.ath, accountS.id, { status: "COMPLETED" })).status).toBe(404); // lo suyo lo anota ella
    expect((await patch(id, accountS.id, { status: "COMPLETED" })).status).toBe(404);
    await prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: new Date() } });
    expect((await patch(id, s.id, { status: "COMPLETED" })).status).toBe(403);
    await prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: null } });
    await prisma.user.update({ where: { id }, data: { processingRestrictedAt: new Date() } });
    expect((await patch(id, s.id, { status: "COMPLETED" })).status).toBe(403);
    expect(await prisma.trainingSession.count({ where: { id: { in: [s.id, accountS.id] }, status: "PLANNED" } })).toBe(2);
  });

  it("la comparativa junta cuentas y fichas; archivadas, limitadas y ajenas no salen", async () => {
    const { coachOverview } = await import("@/lib/coach/overview");
    const id = await ficha("E6 Compara");
    const arch = await ficha("E6 Archivada");
    await prisma.managedAthlete.update({ where: { userId: arch }, data: { archivedAt: new Date() } });
    const s = await session(id, -1);
    await session(U.ath, -2, { status: "COMPLETED" });
    as("owner");
    await patch(id, s.id, { status: "COMPLETED" });
    const o = await coachOverview(current as never);
    expect(o.links.map((l) => l.athleteId)).toEqual([U.ath]);
    const aliases = o.fichas.map((f) => f.alias);
    expect(aliases).toContain("E6 Compara");
    expect(aliases).not.toContain("E6 Archivada");
    expect(aliases).not.toContain("E6 Ajena"); // limitada en el test anterior
    expect(o.fichaSessions.some((x) => x.id === s.id)).toBe(true);
    expect(o.sessions.every((x) => x.userId === U.ath)).toBe(true);
    as("other");
    expect((await coachOverview(current as never)).fichas).toEqual([]);
  });
});
