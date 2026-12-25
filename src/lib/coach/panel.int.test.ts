// Integración con BD real (v3.12 E8): el panel solo enseña lo que la cartera permite.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStamp } from "@/test/stamp";

describe.skipIf(!process.env.DATABASE_URL)("E8 · panel de la entrenadora (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let panelOf: (who: string, days: number | null) => Promise<Awaited<ReturnType<typeof import("./panel-service").coachPanel>>>;
  let D: typeof import("@/lib/dates");
  const t = testStamp();
  const U: Record<string, string> = {};
  const comp = (userId: string, title: string, offset: number) => prisma.calendarEvent.create({ data: { userId, type: "COMPETITION", title, startAt: D.addDays(D.today(), offset) } });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    D = await import("@/lib/dates");
    const { coachPanel } = await import("./panel-service");
    const { portfolio } = await import("@/lib/managed/portfolio");
    panelOf = async (who, days) => coachPanel(await portfolio({ id: U[who], role: "COACH" }), days);
    for (const k of ["owner", "other"]) U[k] = (await prisma.user.create({ data: { email: `e8-${k}-${t}@test.dev`, role: "COACH", passwordHash: "x" } })).id;
    for (const k of ["shares", "hides"]) U[k] = (await prisma.user.create({ data: { email: `e8-${k}-${t}@test.dev`, name: `E8 ${k}`, passwordHash: "x" } })).id;
    await prisma.coachAthlete.create({ data: { coachId: U.owner, athleteId: U.shares, status: "ACTIVE", scopes: ["PLANNING"], canPlan: true } });
    await prisma.coachAthlete.create({ data: { coachId: U.owner, athleteId: U.hides, status: "ACTIVE", scopes: ["SESSIONS"], canPlan: false } });
    const { createManagedAthlete } = await import("@/lib/managed/service");
    for (const k of ["ficha", "limited", "archived"]) U[k] = (await createManagedAthlete({ id: U.owner, role: "COACH" }, { alias: `E8 ${k}`, category: "Sub-18", consent: true })).userId;
    await prisma.user.update({ where: { id: U.limited }, data: { processingRestrictedAt: new Date() } });
    await prisma.managedAthlete.update({ where: { userId: U.archived }, data: { archivedAt: new Date() } });
    for (const k of ["shares", "hides", "ficha", "limited", "archived"]) await comp(U[k], "E8 Control", 10);
    await comp(U.ficha, "E8 Pasada", -1);
    await comp(U.ficha, "E8 Lejos", 61);
    await prisma.calendarEvent.create({ data: { userId: U.shares, type: "OTHER", title: "E8 Médico", startAt: D.addDays(D.today(), 3) } });
    const day = D.addDays(D.today(), 3);
    const m = await prisma.planMeso.create({ data: { userId: U.ficha, code: "P1", name: "P", startDate: day, endDate: day, intro: [], weeks: [], variants: [], source: "MANUAL", status: "ACTIVE" } });
    await prisma.planDay.create({ data: { userId: U.ficha, mesoId: m.id, key: "k", code: "S1", date: day, title: "D", type: "STRENGTH", content: [] } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { managedById: { in: Object.values(U) } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("planes, competiciones conjuntas y permisos: sin PLANNING, archivada, limitada y otros eventos no salen", async () => {
    const p = await panelOf("owner", null);
    expect(p.ending).toEqual([expect.objectContaining({ id: U.ficha, text: "acaba en 3 días" })]);
    expect(p.noPlan.map((x) => x.id)).toEqual([U.shares]);
    expect(p.competitions).toEqual([{ date: D.toIsoDay(D.addDays(D.today(), 10)), title: "E8 Control", athletes: [{ id: U.ficha, name: "E8 ficha" }, { id: U.shares, name: "E8 shares" }] }]);
    expect(p.silent).toEqual([]);
  });

  it("sin registro: con plazo, y anotar una sesión, una marca o un test la quita", async () => {
    await prisma.managedAthlete.update({ where: { userId: U.ficha }, data: { createdAt: D.addDays(D.today(), -20) } });
    await prisma.trainingSession.create({ data: { userId: U.ficha, date: D.addDays(D.today(), -1), type: "MIXED", status: "PLANNED" } }); // planificada no es registro
    expect((await panelOf("owner", 14)).silent.map((x) => x.id)).toEqual([U.ficha]);
    const s = await prisma.trainingSession.create({ data: { userId: U.ficha, date: D.addDays(D.today(), -2), type: "MIXED", status: "SKIPPED" } });
    expect((await panelOf("owner", 14)).silent).toEqual([]);
    await prisma.trainingSession.delete({ where: { id: s.id } });
    await prisma.testResult.create({ data: { userId: U.ficha, testKey: "cmj", name: "CMJ", unit: "cm", higherIsBetter: true, value: 30, date: D.addDays(D.today(), -14) } });
    expect((await panelOf("owner", 14)).silent[0].text).toBe("último registro hace 14 días");
    expect((await panelOf("owner", 15)).silent).toEqual([]);
  });

  it("otra entrenadora no ve nada", async () => {
    expect(await panelOf("other", 1)).toEqual({ ending: [], noPlan: [], silent: [], competitions: [] });
  });
});
