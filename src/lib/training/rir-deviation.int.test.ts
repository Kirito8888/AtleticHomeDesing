// v3.7 AT4 · Sugerencia de kg por desviación de RIR con BD real: solo con regla activa, solo lectura (RM y plan intactos).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("rir-deviation (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./rir-deviation-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  let prefs: typeof import("@/lib/rules/prefs-service");
  let userId: string;
  let otherId: string;
  let nextSession: string;
  let testSession: string;
  const stamp = Date.now();
  const day = (n: number) => new Date(`2026-10-${String(n).padStart(2, "0")}T00:00:00Z`);

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./rir-deviation-service");
    ar = await import("@/lib/rules/athlete-rules-service");
    prefs = await import("@/lib/rules/prefs-service");
    userId = (await prisma.user.create({ data: { email: `rir-${stamp}@test.dev` } })).id;
    otherId = (await prisma.user.create({ data: { email: `rir-o-${stamp}@test.dev` } })).id;
    const ex = await prisma.exercise.create({ data: { userId, name: "Sentadilla sintética" } });
    const meso = await prisma.planMeso.create({
      data: { userId, code: "M1", name: "Bloque", startDate: day(5), endDate: day(30), intro: [], weeks: [], variants: [], annexes: [] },
    });
    const row = (exercise: string) => [{ kind: "table", rows: [{ exercise, sets: "3 × 5", load: "80 kg", rir: "2", rest: "", how: "", ramp: false }] }];
    const mk = async (n: number, status: "COMPLETED" | "PLANNED", rpe: number | null, rows = row("Sentadilla sintética"), week = 1) => {
      const s = await prisma.trainingSession.create({ data: { userId, date: day(n), type: "STRENGTH", status } });
      await prisma.planDay.create({ data: { userId, mesoId: meso.id, key: `M1|-|${n}`, code: `S${n}`, week, date: day(n), title: "Fuerza", type: "STRENGTH", sessionId: s.id, content: rows } });
      if (rpe != null) {
        const ss = await prisma.strengthSession.create({ data: { sessionId: s.id } });
        for (let i = 0; i < 3; i++) await prisma.strengthSet.create({ data: { strengthSessionId: ss.id, exerciseId: ex.id, order: i, setIndex: i, reps: 5, weightKg: 80, rpe } });
      }
      return s.id;
    };
    await mk(6, "COMPLETED", 10); // RIR 0 con 2 pedido
    await mk(8, "COMPLETED", 10);
    nextSession = await mk(12, "PLANNED", null);
    testSession = await mk(14, "PLANNED", null, row("Sentadilla sintética · SERIE DE TEST"));
    await prisma.oneRepMax.create({ data: { userId, name: "Sentadilla sintética", nameKey: "sentadilla sintetica", kg: 100, effectiveFrom: day(1) } });
  });
  afterAll(async () => {
    await prisma.trainingSession.deleteMany({ where: { userId } }); // las series bloquean borrar el ejercicio (Restrict)
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  });

  it("sin regla no hay propuesta", async () => {
    expect((await svc.nextSessionSuggestions(userId, nextSession)).suggestions).toEqual({});
  });

  it("con regla y dos sesiones a RIR más bajo propone menos kg con el motivo, sin tocar RM ni plan", async () => {
    await ar.createRule(userId, { key: "rir", kind: "rir-deviation", enabled: true, params: { rir: 1, sessions: 2, direction: "harder" } });
    const r = await svc.nextSessionSuggestions(userId, nextSession);
    const s = Object.values(r.suggestions)[0];
    expect(s.kg).toBeLessThan(80);
    expect(s.why).toMatch(/2 últimas sesiones/);
    const rm = await prisma.oneRepMax.findMany({ where: { userId } });
    expect(rm.map((x) => x.kg)).toEqual([100]);
    const days = await prisma.planDay.findMany({ where: { userId, sessionId: nextSession } });
    expect(JSON.stringify(days[0].content)).toContain("80 kg");
  });

  it("solo con una sesión que no llega a la racha, no propone", async () => {
    await ar.updateRule(userId, "rir", { params: { rir: 1, sessions: 3, direction: "harder" } });
    expect((await svc.nextSessionSuggestions(userId, nextSession)).suggestions).toEqual({});
    await ar.updateRule(userId, "rir", { params: { rir: 1, sessions: 2, direction: "harder" } });
  });

  it("día de test (fila «SERIE DE TEST» o semana marcada en Ajustes): sin propuesta y se avisa", async () => {
    expect(await svc.nextSessionSuggestions(userId, testSession)).toEqual({ suggestions: {}, testWeek: true });
    await prefs.updatePrefs(userId, { rmTestWeeks: [1] });
    expect(await svc.nextSessionSuggestions(userId, nextSession)).toEqual({ suggestions: {}, testWeek: true });
  });

  it("otra cuenta no ve nada", async () => {
    expect(await svc.nextSessionSuggestions(otherId, nextSession)).toEqual({ suggestions: {}, testWeek: false });
  });
});
