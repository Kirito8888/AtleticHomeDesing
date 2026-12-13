// Integración con BD real: avisos de «Mis reglas» desde el control rápido y las sesiones técnicas.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("motor de reglas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./rules-service") & typeof import("./alerts-service");
  let ar: typeof import("./athlete-rules-service");
  let userId: string;
  const TODAY = "2026-11-11";

  const tech = (date: string, data: { isCompetition?: boolean; attempts?: number[]; event?: "JAVELIN" | "LONG_JUMP" }) =>
    prisma.trainingSession.create({
      data: {
        userId,
        date: new Date(date),
        type: "TECHNICAL",
        technical: {
          create: {
            event: data.event ?? "JAVELIN",
            isCompetition: data.isCompetition ?? false,
            attempts: { create: (data.attempts ?? []).map((markM, order) => ({ order, markM })) },
          },
        },
      },
    });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = { ...(await import("./rules-service")), ...(await import("./alerts-service")) };
    ar = await import("./athlete-rules-service");
    userId = (await prisma.user.create({ data: { email: `rules-${Date.now()}@test.dev` } })).id;
    await prisma.recoveryMetrics.create({ data: { userId, date: new Date("2026-11-09"), squeezePain: 5 } });
    // 4 semanas de base con 10 lanzamientos; esta semana: competición sin intentos (6) + 8 + un salto (no cuenta).
    for (const d of ["2026-10-13", "2026-10-20", "2026-10-27", "2026-11-03"]) await tech(d, { attempts: Array(10).fill(30) });
    await tech("2026-11-08", { attempts: Array(8).fill(30) }); // domingo: semana anterior → base de 18
    await tech("2026-11-09", { isCompetition: true });
    await tech("2026-11-10", { attempts: Array(8).fill(31) });
    await tech("2026-11-10", { event: "LONG_JUMP", attempts: Array(20).fill(5) });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
  });

  it("cuenta nueva: ningún aviso ni tope, aunque los datos los dispararían (v3.7 AT1a)", async () => {
    expect(await svc.rulesToday(userId, TODAY)).toEqual([]);
    expect((await svc.throwWeeks(userId, TODAY)).cap).toBeNull();
    expect(await ar.throwGapHours(userId)).toBeNull();
  });

  it("competición sin intentos = 6 y los saltos no cuentan; el tope sale de la regla", async () => {
    await ar.upsertRule(userId, { key: "throw-cap", kind: "throw-cap", enabled: true, params: { ratio: 1.3 } });
    const { weeks, cap } = await svc.throwWeeks(userId, TODAY);
    expect(weeks.map((w) => w.throws)).toEqual([10, 10, 10, 18, 14]);
    expect(cap).toBe(Math.round(12 * 1.3));
    await ar.deleteRule(userId, "throw-cap");
  });

  it("regla sintética activa avisa, desactivada no, y el umbral es el de la regla", async () => {
    await ar.upsertRule(userId, { key: "zona-a", kind: "pain-check", enabled: true, params: { field: "squeezePain", max: 3, repeat: false } });
    await ar.upsertRule(userId, { key: "throw-gap", kind: "throw-gap", enabled: true, params: { hours: 48 } });
    expect((await svc.rulesToday(userId, TODAY)).map((a) => a.id).sort()).toEqual(["throw-gap", "zona-a"]);
    expect(await ar.throwGapHours(userId)).toBe(48);
    await ar.setRuleEnabled(userId, "zona-a", false);
    expect((await svc.rulesToday(userId, TODAY)).map((a) => a.id)).toEqual(["throw-gap"]);
    await ar.upsertRule(userId, { key: "throw-gap", kind: "throw-gap", enabled: true, params: { hours: 24 } });
    expect(await svc.rulesToday(userId, TODAY)).toEqual([]);
  });

  it("valida con el catálogo y solo toca reglas propias", async () => {
    await expect(ar.upsertRule(userId, { key: "x", kind: "throw-gap", enabled: true, params: { hours: 999 } })).rejects.toMatchObject({ status: 400 });
    await expect(ar.setRuleEnabled(userId, "no-existe", true)).rejects.toMatchObject({ status: 404 });
    const other = (await prisma.user.create({ data: { email: `rules-other-${Date.now()}@test.dev` } })).id;
    try {
      await expect(ar.setRuleEnabled(other, "zona-a", true)).rejects.toMatchObject({ status: 404 });
      await expect(ar.deleteRule(other, "throw-gap")).rejects.toMatchObject({ status: 404 });
      expect(await ar.listRules(other)).toEqual([]);
    } finally {
      await prisma.user.delete({ where: { id: other } });
    }
  });

  it("las reglas salen en la exportación y la restauración las recupera validadas", async () => {
    const { exportAccount } = await import("@/lib/account/service");
    const { restoreExport } = await import("@/lib/account/restore");
    const data = (await exportAccount(userId, { modules: ["training"] })) as { training: { alertRules: Array<{ key: string }> } };
    expect(data.training.alertRules.map((r) => r.key).sort()).toEqual(["throw-gap", "zona-a"]);
    const copy = (await prisma.user.create({ data: { email: `rules-copy-${Date.now()}@test.dev` } })).id;
    try {
      data.training.alertRules.push({ key: "mala", kind: "throw-gap", enabled: true, params: { hours: -1 } } as never);
      await restoreExport(copy, data);
      expect((await ar.listRules(copy)).map((r) => [r.key, r.enabled]).sort()).toEqual([["throw-gap", true], ["zona-a", false]]);
    } finally {
      await prisma.user.delete({ where: { id: copy } });
    }
  });

  it("una regla guardada con parámetros inválidos (p. ej. editada a mano en la BD) se ignora", async () => {
    await prisma.athleteRule.create({ data: { userId, key: "rota", kind: "pain-check", enabled: true, params: { field: "squeezePain" } } });
    expect((await svc.rulesToday(userId, TODAY)).map((a) => a.id)).toEqual([]);
  });
});

describe.skipIf(!HAS_DB)("motor de reglas · combinadas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./rules-service") & typeof import("./alerts-service");
  let userId: string;
  const TODAY = "2026-11-11";

  const series = (date: string, reps: number, source?: string) =>
    prisma.trainingSession.create({
      data: { userId, date: new Date(date), type: "TRACK", source, track: { create: { modality: "SPRINT", intervals: { create: Array.from({ length: reps }, (_, order) => ({ order, distanceM: 100 })) } } } },
    });
  const jumps = (date: string, n: number, source?: string) =>
    prisma.trainingSession.create({ data: { userId, date: new Date(date), type: "TECHNICAL", source, technical: { create: { event: "LONG_JUMP", attempts: { create: Array.from({ length: n }, (_, order) => ({ order, markM: 5 })) } } } } });
  const ids = async () => (await svc.rulesToday(userId, TODAY)).map((a) => a.id).sort();

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = { ...(await import("./rules-service")), ...(await import("./alerts-service")) };
    userId = (await prisma.user.create({ data: { email: `rules-comb-${Date.now()}@test.dev` } })).id;
    await prisma.athleteProfile.create({ data: { userId, primaryEvent: "decatlon" } });
    const ar = await import("./athlete-rules-service");
    await ar.upsertRule(userId, { key: "fast-cap", kind: "sprint-cap", enabled: true, params: { ratio: 1.3 } });
    await ar.upsertRule(userId, { key: "jump-cap", kind: "jump-cap", enabled: true, params: { ratio: 1.3 } });
    for (const d of ["2026-10-13", "2026-10-20", "2026-10-27", "2026-11-03"]) {
      await series(d, 6); // 600 m
      await jumps(d, 20);
    }
    await series("2026-11-10", 7); // 700 m: cabe
    await jumps("2026-11-10", 22); // cabe
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
  });

  it("una decatleta recibe fast-cap y jump-cap solo al superar cada tope, y Strava no cuenta", async () => {
    expect(await ids()).toEqual([]);
    await series("2026-11-10", 50, "STRAVA");
    await jumps("2026-11-10", 99, "STRAVA");
    expect(await ids()).toEqual([]); // un Strava enorme no dispara nada
    await series("2026-11-10", 3);
    expect(await ids()).toEqual(["fast-cap"]);
    await jumps("2026-11-10", 10);
    expect(await ids()).toEqual(["fast-cap", "jump-cap"]);
  });
});
