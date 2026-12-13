// v3.7 AT2 · escalón de la vuelta tras lesión con BD real: la propuesta no cambia nada, solo «Aceptar» mueve `current`;
// guardar criterios ya no sube de fase; la entrenadora solo con RECOVERY + COACH_RECOVERY; ajena = 404. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("vuelta por escalones (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let step: typeof import("./return-step-service");
  let proto: typeof import("./protocol-service");
  let session: typeof import("@/lib/auth/session");
  let rules: typeof import("@/lib/rules/rules-service");
  const t = testStamp();
  let me: string;
  let other: string;
  let coach: { id: string; role: "COACH" };
  let injuryId: string;
  let linkId: string;
  let day: typeof import("@/lib/dates");

  const phases = [
    { name: "A", maxPain: 2, criteria: [{ text: "uno", done: true }], advanceAfter: 2, throwCap: { session: 4, week: 9 } },
    { name: "B", maxPain: 2, criteria: [{ text: "dos", done: false }], advanceAfter: 2 },
    { name: "C", maxPain: 1, criteria: [{ text: "tres", done: false }] },
  ];
  const sessionOn = async (daysAgo: number, pain?: number) =>
    prisma.trainingSession.create({
      data: {
        userId: me,
        date: day.addDays(day.today(), -daysAgo),
        type: "STRENGTH",
        status: "COMPLETED",
        ...(pain != null ? { feelings: [{ area: "KNEE", pain }] } : {}),
      },
    });

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    prisma = (await import("@/lib/prisma")).prisma;
    step = await import("./return-step-service");
    proto = await import("./protocol-service");
    session = await import("@/lib/auth/session");
    rules = await import("@/lib/rules/rules-service");
    day = await import("@/lib/dates");
    me = (await prisma.user.create({ data: { email: `rs-me-${t}@test.dev` } })).id;
    other = (await prisma.user.create({ data: { email: `rs-ot-${t}@test.dev` } })).id;
    coach = { id: (await prisma.user.create({ data: { email: `rs-co-${t}@test.dev`, role: "COACH" } })).id, role: "COACH" };
    injuryId = (await prisma.injury.create({ data: { userId: me, area: "KNEE", pain: 0, startedOn: day.addDays(day.today(), -30) } })).id;
    await proto.startProtocol(me, injuryId);
    await prisma.returnProtocol.update({ where: { injuryId }, data: { phases, createdAt: day.addDays(day.today(), -20) } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("sin sesiones suficientes: bloqueado con el motivo; nada cambia", async () => {
    await sessionOn(3, 0);
    const p = await step.returnProposal(me);
    expect(p?.step.kind).toBe("blocked");
    expect(p?.step.reason).toContain("llevas 1 de 2");
    expect((await prisma.returnProtocol.findUnique({ where: { injuryId } }))!.current).toBe(0);
  });

  it("tras N sesiones sin dolor propone subir, pero `current` no cambia hasta «Aceptar»", async () => {
    await sessionOn(2, 1);
    const p = await step.returnProposal(me, injuryId);
    expect(p?.step).toMatchObject({ kind: "advance", from: 0, to: 1 });
    expect((await prisma.returnProtocol.findUnique({ where: { injuryId } }))!.current).toBe(0);
    // guardar criterios no mueve la fase (antes la derivaba de los criterios)
    await proto.saveProtocol(me, injuryId, phases.map((ph) => ({ ...ph, criteria: ph.criteria.map((c) => ({ ...c, done: true })) })));
    expect((await prisma.returnProtocol.findUnique({ where: { injuryId } }))!.current).toBe(0);
  });

  it("«Aceptar» solo vale con la propuesta vigente (409 si no) y fija `since` en el servidor", async () => {
    await expect(step.acceptStep(me, injuryId, { from: 0, to: 2 })).rejects.toMatchObject({ status: 409 });
    await expect(step.acceptStep(me, injuryId, { from: 1, to: 2 })).rejects.toMatchObject({ status: 409 });
    expect(await step.acceptStep(me, injuryId, { from: 0, to: 1 })).toEqual({ ok: true, current: 1 });
    const row = (await prisma.returnProtocol.findUnique({ where: { injuryId } }))!;
    expect(row.current).toBe(1);
    expect((row.phases as Array<{ since?: string }>)[1].since).toBeTruthy();
    // un cliente no puede escribir `since` por PUT
    await proto.saveProtocol(me, injuryId, phases.map((ph, i) => ({ ...ph, since: i === 2 ? "2020-01-01T00:00:00Z" : undefined })));
    expect(((await prisma.returnProtocol.findUnique({ where: { injuryId } }))!.phases as Array<{ since?: string | null }>)[2].since ?? null).toBeNull();
  });

  it("con dolor por encima: repetir y luego bajar; nada cambia solo", async () => {
    await sessionOn(0, 6);
    const rep = await step.returnProposal(me);
    expect(rep?.step.kind).toBe("repeat");
    await prisma.injury.update({ where: { id: injuryId }, data: { pain: 7 } });
    const down = await step.returnProposal(me);
    expect(down?.step).toMatchObject({ kind: "step-down", from: 1, to: 0 });
    expect((await prisma.returnProtocol.findUnique({ where: { injuryId } }))!.current).toBe(1);
    expect(await step.acceptStep(me, injuryId, { from: 1, to: 0 })).toEqual({ ok: true, current: 0 });
  });

  it("lo importado de Strava no cuenta como sesión sin dolor", async () => {
    await prisma.trainingSession.create({ data: { userId: me, date: day.today(), type: "TRACK", status: "COMPLETED", source: "STRAVA" } });
    const p = await step.returnProposal(me);
    // la fase se reinició hoy al bajar: solo cuenta la sesión de hoy con molestia; la de Strava (hoy también) no
    expect(p!.sessionsSince).toBe(1);
  });

  it("los topes de la fase llegan al motor y mandan sobre AT3 sin «qué cuenta» configurado", async () => {
    const inputs = await rules.loadRuleInputs(me, day.toIsoDay(day.today()));
    expect(inputs.returnProtocol?.phase).toBe("A");
    expect(inputs.returnProtocol?.caps?.map((c) => c.key)).toEqual(["return-cap-session", "return-cap-week"]);
  });

  it("acceso: la dueña sí; ajena 404; entrenadora solo con RECOVERY + COACH_RECOVERY", async () => {
    await expect(step.acceptStep(other, injuryId, { from: 0, to: 1 })).rejects.toMatchObject({ status: 404 });
    expect(await step.returnProposal(other, injuryId)).toBeNull(); // la ruta lo convierte en 404
    // sin vínculo
    await expect(session.resolveAthleteId(coach as never, me, "RECOVERY")).rejects.toMatchObject({ status: 403 });
    const link = await prisma.coachAthlete.create({ data: { coachId: coach.id, athleteId: me, status: "ACTIVE", scopes: ["RECOVERY"] } });
    linkId = link.id;
    // vínculo con RECOVERY pero sin consentimiento expreso
    await expect(session.resolveAthleteId(coach as never, me, "RECOVERY")).rejects.toMatchObject({ status: 403 });
    await prisma.consent.create({ data: { userId: me, purpose: "COACH_RECOVERY", version: "2026-11-14", granted: true } });
    expect(await session.resolveAthleteId(coach as never, me, "RECOVERY")).toBe(me);
    expect(linkId).toBeTruthy();
  });
});
