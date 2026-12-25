// Integración con BD real (v3.11 E4): el plan de una ficha se crea, copia, activa y cambia de versión con destino explícito.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { mesoPdf, versionsPdf } from "@/test/plan-fixtures";
import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" } = { id: "", role: "COACH" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
type Handler = (r: NextRequest, x: never) => Promise<Response>;

describe.skipIf(!HAS_DB)("E4 · plan en la ficha (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const t = testStamp();
  const U: Record<string, string> = {};
  let ficha: string;
  let tpl: string;
  const day = (weekday: number) => ({ weekday, title: `E4 día ${weekday}`, durationMin: 60, type: "STRENGTH", content: [{ kind: "table", rows: [{ exercise: "Sentadilla", sets: "3 × 5", load: "60 kg", rir: "2", rest: "2′", how: "", ramp: false }] }] });

  const call = async (h: unknown, method: string, url: string, params: Record<string, string>, body?: unknown) => {
    const res = await (h as Handler)(new NextRequest(new URL(url, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve(params) } as never);
    return { status: res.status, body: await res.json() };
  };
  const q = (id = ficha) => `?athleteId=${id}`;
  const as = (k: string, role: "ATHLETE" | "COACH" = "COACH") => void (current = { id: U[k], role });
  const upload = async (athleteId: string, bytes: Uint8Array, commit: boolean, checkName?: string) => {
    const { POST } = await import("@/app/api/planning/import/route");
    const f = new FormData();
    f.append("files", new File([bytes as Uint8Array<ArrayBuffer>], "plan.pdf"));
    f.append("athleteId", athleteId);
    if (checkName) f.append("checkName", checkName);
    const res = await POST(new NextRequest(`http://localhost:3000/api/planning/import${commit ? "?commit=1" : ""}`, { method: "POST", headers: { origin: "http://localhost:3000" }, body: f }), undefined);
    return { status: res.status, body: await res.json() };
  };

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    for (const [k, role] of [["owner", "COACH"], ["other", "COACH"], ["ath", "ATHLETE"]] as const) U[k] = (await prisma.user.create({ data: { email: `e4-${k}-${t}@test.dev`, role, passwordHash: "x" } })).id;
    ficha = (await (await import("./service")).createManagedAthlete({ id: U.owner, role: "COACH" }, { alias: "E4 Ficha", category: "Sub-18", consent: true })).userId;
    // atleta CON cuenta que deja planificar
    await prisma.coachAthlete.create({ data: { coachId: U.owner, athleteId: U.ath, status: "ACTIVE", scopes: ["PLANNING", "LOAD", "SESSIONS"], canPlan: true } });
    tpl = (await prisma.weekTemplate.create({ data: { userId: U.owner, name: "E4 semana", days: [day(0), day(2)] } })).id;
  });
  afterAll(async () => {
    const ids = Object.values(U);
    await prisma.user.deleteMany({ where: { managedById: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });

  it("PDF en la ficha: la vista previa no escribe y avisa del nombre real; al confirmar entra en la ficha, no en la entrenadora", async () => {
    as("owner");
    const prev = await upload(ficha, mesoPdf("Persona Ficticia"), false, "Persona Ficticia");
    expect(prev.status).toBe(200);
    expect(prev.body.nameWarnings).toHaveLength(2);
    expect(await prisma.planMeso.count({ where: { userId: ficha } })).toBe(0);
    // el nombre escrito no queda en ninguna parte (ni actividad ni errores)
    expect(JSON.stringify(await prisma.securityEvent.findMany({ where: { userId: { in: [U.owner, ficha] } } }))).not.toMatch(/Ficticia/);
    expect((await upload(ficha, mesoPdf(), true)).status).toBe(201);
    expect(await prisma.planMeso.count({ where: { userId: ficha, code: "M5", status: "ACTIVE" } })).toBe(1);
    expect(await prisma.trainingSession.count({ where: { userId: ficha, status: "PLANNED" } })).toBeGreaterThan(0);
    expect(await prisma.planMeso.count({ where: { userId: U.owner } })).toBe(0);
    // una atleta con cuenta no recibe estos avisos (el plan es suyo y lleva su nombre)
    expect((await upload(U.ath, mesoPdf("Persona Ficticia"), false, "Persona")).body.nameWarnings).toBeUndefined();
    as("other");
    expect((await upload(ficha, mesoPdf(), true)).status).toBe(403);
  });

  it("plan a mano: nace como borrador en la ficha, se rellena, se copia una semana tipo de la entrenadora y se activa", async () => {
    as("owner");
    const manual = await import("@/app/api/planning/manual/route");
    const dayR = await import("@/app/api/planning/manual/day/[id]/route");
    const all = await import("@/app/api/planning/manual/day/[id]/all-weeks/route");
    const dup = await import("@/app/api/planning/manual/[code]/duplicate/route");
    const wt = await import("@/app/api/planning/manual/[code]/week-template/route");
    const act = await import("@/app/api/ai-plan/[code]/activate/route");
    const del = await import("@/app/api/planning/plan/[code]/route");
    // la entrenadora tiene su propio P1: mismo código, otra cuenta
    const own = await call(manual.POST, "POST", "/api/planning/manual", {}, { name: "Mío", start: "2030-01-07", weeks: 2, weekdays: [0], type: "STRENGTH" });
    const r = await call(manual.POST, "POST", `/api/planning/manual${q()}`, {}, { name: "De la ficha", start: "2030-01-07", weeks: 2, weekdays: [0], type: "STRENGTH" });
    expect([own.body.code, r.body.code]).toEqual(["P1", "P1"]);
    const meso = await prisma.planMeso.findUniqueOrThrow({ where: { userId_code: { userId: ficha, code: "P1" } }, include: { days: { orderBy: { date: "asc" } } } });
    expect(meso.status).toBe("DRAFT");
    const before = await prisma.trainingSession.count({ where: { userId: ficha } });
    const d = { title: "Fuerza", durationMin: 70, type: "STRENGTH", notes: "", rows: [{ exercise: "Peso muerto", sets: "3 × 5", load: "80 kg", rir: "2", rest: "3′", how: "" }] };
    expect((await call(dayR.PUT, "PUT", `/x${q()}`, { id: meso.days[0].id }, d)).status).toBe(200);
    // sin `athleteId` ese día no es suyo
    expect((await call(dayR.PUT, "PUT", "/x", { id: meso.days[0].id }, d)).status).toBe(404);
    expect((await call(all.POST, "POST", `/x${q()}`, { id: meso.days[0].id }, { day: d, exercises: ["Peso muerto"], dryRun: true })).status).toBe(200);
    expect((await call(dup.POST, "POST", `/x${q()}`, { code: "P1" }, { from: 1 })).body).toEqual({ copied: 1 });
    expect((await call(wt.PUT, "PUT", `/x${q()}`, { code: "P1" }, { week: 2, templateId: tpl })).body).toEqual({ applied: 2 });
    // guardar una semana de la ficha como semana tipo: se la queda la entrenadora
    expect((await call(wt.POST, "POST", `/x${q()}`, { code: "P1" }, { name: "Desde ficha", week: 1 })).status).toBe(200);
    expect(await prisma.weekTemplate.count({ where: { userId: ficha } })).toBe(0);
    expect(await prisma.weekTemplate.count({ where: { userId: U.owner, name: "Desde ficha" } })).toBe(1);
    expect(await prisma.trainingSession.count({ where: { userId: ficha } })).toBe(before); // borrador: ninguna sesión
    expect((await call(act.POST, "POST", `/x${q()}`, { code: "P1" })).body.sessionsCreated).toBe(3);
    // borrar el de la ficha no toca el de la entrenadora (mismo código)
    expect((await call(del.DELETE, "DELETE", `/x${q()}`, { code: "P1" })).body).toEqual({ sessionsRemoved: 3 });
    expect(await prisma.planMeso.count({ where: { userId: U.owner, code: "P1", status: "DRAFT" } })).toBe(1);
  });

  it("varios a la vez: cuenta y ficha reciben borrador; el de la ficha lo activa la entrenadora y el de la cuenta, NO", async () => {
    as("owner");
    const multi = await import("@/lib/coach/multi-plan");
    const act = await import("@/app/api/ai-plan/[code]/activate/route");
    const o = await multi.multiPlanOverview(current as never);
    expect(o.athletes.find((a) => a.id === ficha)).toMatchObject({ managed: true, eligible: true });
    expect(o.athletes.find((a) => a.id === U.ath)).toMatchObject({ managed: false, eligible: true });
    const input = { source: { kind: "template" as const, id: tpl }, start: "2030-03-04", athleteIds: [ficha, U.ath], rpe: 6 };
    expect((await multi.previewAssignment(current as never, input)).athletes).toHaveLength(2);
    const r = await multi.applyAssignment(current as never, { ...input, confirm: true });
    expect(r.created.map((c) => c.athleteId).sort()).toEqual([ficha, U.ath].sort());
    const codeOf = (id: string) => r.created.find((c) => c.athleteId === id)!.code;
    expect(await prisma.planMeso.findMany({ where: { userId: { in: [ficha, U.ath] }, code: { startsWith: "P" } }, select: { status: true } })).toEqual([{ status: "DRAFT" }, { status: "DRAFT" }]);
    expect((await call(act.POST, "POST", `/x${q(U.ath)}`, { code: codeOf(U.ath) })).status).toBe(404); // con cuenta: decide ella
    expect((await call(act.POST, "POST", `/x${q()}`, { code: codeOf(ficha) })).body.sessionsCreated).toBe(2);
    as("ath", "ATHLETE");
    expect((await call(act.POST, "POST", "/x", { code: codeOf(U.ath) })).body.sessionsCreated).toBe(2);
  });

  it("versión del plan, competición y afinamiento en la ficha", async () => {
    as("owner");
    const variant = await import("@/app/api/planning/plan/variant/route");
    const events = await import("@/app/api/planning/events/route");
    const taper = await import("@/app/api/planning/taper/route");
    expect((await upload(ficha, versionsPdf(), true)).status).toBe(201);
    const m9 = async () => (await prisma.planMeso.findUniqueOrThrow({ where: { userId_code: { userId: ficha, code: "M9" } } })).variant;
    expect(await m9()).toBe("B");
    expect((await call(variant.POST, "POST", `/x${q()}`, {}, { code: "M9", variant: "A-V" })).status).toBe(200);
    expect(await m9()).toBe("A-V");
    // la competición del plan (viernes 26/02/2027) está en la ficha; otra se añade a mano
    expect(await prisma.calendarEvent.count({ where: { userId: ficha, type: "COMPETITION" } })).toBeGreaterThan(0);
    const ev = await call(events.POST, "POST", `/x${q()}`, {}, { type: "COMPETITION", title: "E4 control", startAt: "2030-03-07" });
    expect(ev.status).toBe(201);
    const tp = await call(taper.POST, "POST", `/x${q()}`, {}, { eventId: ev.body.id, apply: true });
    expect(tp.body.days).toBeGreaterThan(0);
    expect(await prisma.planDay.count({ where: { userId: ficha, taperPct: { not: null } } })).toBe(tp.body.days);
    expect((await call(taper.POST, "POST", `/x${q()}`, {}, { eventId: ev.body.id, apply: false })).body.pct).toBe(0);
  });

  it("aislamiento: otra entrenadora, una atleta y una ficha archivada o limitada no planifican por ninguna ruta", async () => {
    const mods = {
      manual: await import("@/app/api/planning/manual/route"),
      dup: await import("@/app/api/planning/manual/[code]/duplicate/route"),
      wt: await import("@/app/api/planning/manual/[code]/week-template/route"),
      act: await import("@/app/api/ai-plan/[code]/activate/route"),
      del: await import("@/app/api/planning/plan/[code]/route"),
      variant: await import("@/app/api/planning/plan/variant/route"),
      taper: await import("@/app/api/planning/taper/route"),
      day: await import("@/app/api/planning/manual/day/[id]/route"),
    };
    const ev = await prisma.calendarEvent.findFirstOrThrow({ where: { userId: ficha } });
    const dayId = (await prisma.planDay.findFirstOrThrow({ where: { userId: ficha, meso: { source: "MANUAL" } } })).id;
    const code = (await prisma.planMeso.findFirstOrThrow({ where: { userId: ficha, source: "MANUAL" } })).code;
    const snap = async () => JSON.stringify([await prisma.planMeso.findMany({ where: { userId: ficha }, orderBy: { id: "asc" } }), await prisma.planDay.findMany({ where: { userId: ficha }, orderBy: { id: "asc" } }), await prisma.trainingSession.count({ where: { userId: ficha } })]);
    const before = await snap();
    const battery = async () => [
      await call(mods.manual.POST, "POST", `/x${q()}`, {}, { name: "Hack", start: "2030-01-07", weeks: 1, weekdays: [0], type: "STRENGTH" }),
      await call(mods.dup.POST, "POST", `/x${q()}`, { code }, { from: 1 }),
      await call(mods.wt.PUT, "PUT", `/x${q()}`, { code }, { week: 1, templateId: tpl }),
      await call(mods.act.POST, "POST", `/x${q()}`, { code }),
      await call(mods.del.DELETE, "DELETE", `/x${q()}`, { code }),
      await call(mods.variant.POST, "POST", `/x${q()}`, {}, { code: "M9", variant: "B" }),
      await call(mods.taper.POST, "POST", `/x${q()}`, {}, { eventId: ev.id, apply: true }),
      await call(mods.day.PUT, "PUT", `/x${q()}`, { id: dayId }, { title: "Hack", durationMin: 5, type: "STRENGTH", notes: "", rows: [] }),
    ];
    as("other");
    expect((await battery()).map((r) => r.status)).toEqual(Array(8).fill(404));
    expect((await call(mods.wt.POST, "POST", `/x${q()}`, { code }, { name: "Robo", week: 1 })).status).toBe(404);
    as("ath", "ATHLETE");
    expect((await battery()).map((r) => r.status)).toEqual(Array(8).fill(404));
    as("owner");
    await prisma.managedAthlete.update({ where: { userId: ficha }, data: { archivedAt: new Date() } });
    expect((await battery()).map((r) => r.status)).toEqual(Array(8).fill(403));
    await prisma.managedAthlete.update({ where: { userId: ficha }, data: { archivedAt: null } });
    await prisma.user.update({ where: { id: ficha }, data: { processingRestrictedAt: new Date() } });
    expect((await battery()).map((r) => r.status)).toEqual(Array(8).fill(403));
    await prisma.user.update({ where: { id: ficha }, data: { processingRestrictedAt: null } });
    expect(await snap()).toBe(before);
  });
});
