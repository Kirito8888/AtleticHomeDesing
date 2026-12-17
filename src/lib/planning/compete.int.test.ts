// v3.9 AT11 · condiciones para competir con BD real: sin condición no hay estado; dolor por encima = «no todavía»,
// al anotar el control que la cumple = «puedes»; condición de otra competición no se aplica; fase de AT2 y criterios;
// otra cuenta no ve nada. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL) && Boolean(process.env.TOTP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY);

describe.skipIf(!HAS_DB)("condiciones para competir (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./compete-service");
  let morning: typeof import("@/lib/recovery/morning-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  let dates: typeof import("@/lib/dates");
  const t = testStamp();
  let a: string;
  let b: string;
  let zone: string;
  let evId: string;
  let day: string;

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./compete-service");
    morning = await import("@/lib/recovery/morning-service");
    ar = await import("@/lib/rules/athlete-rules-service");
    dates = await import("@/lib/dates");
    day = dates.toIsoDay(dates.today());
    a = (await prisma.user.create({ data: { email: `cp-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `cp-b-${t}@test.dev` } })).id;
    zone = (await morning.createZone(a, { name: "Zona sintética", side: "none", days: [1, 2, 3, 4, 5, 6, 7] })).id;
    evId = (await prisma.calendarEvent.create({ data: { userId: a, type: "COMPETITION", title: "Competición sintética", startAt: dates.addDays(dates.today(), 5) } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("sin condiciones no hay estado, aunque haya competición", async () => {
    expect(await svc.nextCompeteStatus(a)).toBeNull();
    expect((await svc.upcomingCompetitions(a)).map((c) => c.key)).toEqual([`ev:${evId}`]);
  });

  it("condición desactivada = no cuenta; activada sin control = «falta dato»", async () => {
    await ar.upsertRule(a, { key: "competir-dolor", kind: "compete-pain", enabled: false, params: { competition: `ev:${evId}`, zone, max: 2, days: 1 } });
    expect(await svc.nextCompeteStatus(a)).toBeNull();
    await ar.updateRule(a, "competir-dolor", { enabled: true });
    expect((await svc.nextCompeteStatus(a))!.verdict.state).toBe("missing");
  });

  it("dolor por encima = «no todavía»; al anotar el control que la cumple = «puedes»", async () => {
    await morning.saveMorning(a, { date: day, zones: { [zone]: 6 }, hrv: [], savedAt: 1000 });
    const before = (await svc.nextCompeteStatus(a))!;
    expect(before.verdict.state).toBe("not-yet");
    expect(before.verdict.checks[0].reason).toMatch(/dolor 6\/10/);
    await morning.saveMorning(a, { date: day, zones: { [zone]: 1 }, hrv: [], savedAt: 2000 });
    const after = (await svc.competeStatusFor(a, { key: `ev:${evId}`, title: "x", day: dates.toIsoDay(dates.addDays(dates.today(), 5)), href: null }))!;
    expect(after.verdict.state).toBe("ok");
    expect(after.countdown).toBe("D−5");
  });

  it("una condición de otra competición no se aplica; la otra cuenta no ve nada", async () => {
    await ar.upsertRule(a, { key: "competir-otra", kind: "compete-pain", enabled: true, params: { competition: "ev:otra-competicion", zone, max: 0, days: 1 } });
    expect((await svc.nextCompeteStatus(a))!.verdict.checks.map((c) => c.key)).toEqual(["competir-dolor"]);
    expect(await svc.nextCompeteStatus(b)).toBeNull();
    expect(await svc.upcomingCompetitions(b)).toEqual([]);
  });

  it("fase de AT2 y criterios: sin vuelta activa = «falta dato»; con criterios sin marcar = «no todavía»", async () => {
    const injuryId = (await prisma.injury.create({ data: { userId: a, area: "KNEE", pain: 0, startedOn: dates.addDays(dates.today(), -30) } })).id;
    await ar.upsertRule(a, { key: "competir-criterios", kind: "compete-criteria", enabled: true, params: { competition: "all", injury: "no-existe", phase: 1 } });
    expect((await svc.nextCompeteStatus(a))!.verdict.state).toBe("missing");
    await prisma.returnProtocol.create({ data: { userId: a, injuryId, current: 0, phases: [{ name: "Uno", maxPain: 2, criteria: [{ text: "hecho", done: true }, { text: "pendiente", done: false }] }] } });
    await ar.upsertRule(a, { key: "competir-criterios", kind: "compete-criteria", enabled: true, params: { competition: "all", injury: injuryId, phase: 1 } });
    const v = (await svc.nextCompeteStatus(a))!.verdict;
    expect(v.state).toBe("not-yet");
    expect(v.checks.find((c) => c.key === "competir-criterios")!.reason).toBe("falta: pendiente");
    expect((await svc.competeOptions(a)).injuries.map((i) => i.value)).toEqual([injuryId]);
  });
});
