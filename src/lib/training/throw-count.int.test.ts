// Integración con BD real (v3.7 AT3): conteo por tipo, «qué cuenta», topes en la sesión y desgaste del material sin cambios.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("conteo de lanzamientos (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let rules: typeof import("@/lib/rules/rules-service") & typeof import("@/lib/rules/alerts-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  let prefs: typeof import("@/lib/rules/prefs-service");
  let equipment: typeof import("./equipment-service");
  let userId: string;
  const TODAY = "2026-12-10"; // jueves; semana 07/12–13/12

  type K = "FULL" | "APPROACH" | "STANDING" | "WARMUP" | "DRILL" | null;
  const tech = (date: string, data: { isCompetition?: boolean; kinds?: K[]; weights?: (number | null)[]; quick?: Record<string, number> }) =>
    prisma.trainingSession.create({
      data: {
        userId,
        date: new Date(date),
        type: "TECHNICAL",
        status: "COMPLETED",
        technical: {
          create: {
            event: "JAVELIN",
            implementWeightG: 800,
            isCompetition: data.isCompetition ?? false,
            quickCounts: data.quick ?? undefined,
            attempts: { create: (data.kinds ?? []).map((kind, order) => ({ order, markM: 30, kind, implementWeightG: data.weights?.[order] ?? null })) },
          },
        },
      },
    });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    rules = { ...(await import("@/lib/rules/rules-service")), ...(await import("@/lib/rules/alerts-service")) };
    ar = await import("@/lib/rules/athlete-rules-service");
    prefs = await import("@/lib/rules/prefs-service");
    equipment = await import("./equipment-service");
    userId = (await prisma.user.create({ data: { email: `throws-${Date.now()}@test.dev` } })).id;
    await prisma.athleteProfile.create({ data: { userId } });
    // Datos «antiguos» (sin tipo): 10 + competición sin intentos (6)
    await tech("2026-11-30", { kinds: Array(10).fill(null) });
    await tech("2026-12-01", { isCompetition: true });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
  });

  it("los datos antiguos dan el mismo total que antes de AT3 y el material el mismo desgaste", async () => {
    const { weeks, cap, configured } = await rules.throwWeeks(userId, TODAY, 2);
    expect(weeks.map((w) => w.throws)).toEqual([16, 0]);
    expect(cap).toBeNull();
    expect(configured).toBe(false);
    await equipment.createEquipment(userId, { name: "Jabalina 800", kind: "JAVELIN", implementWeightG: 800 } as never);
    const [jav] = await equipment.listEquipment(userId, TODAY);
    expect(jav.state.uses).toBe(16);
  });

  it("calentamiento, aproximaciones y completos: «el calentamiento no cuenta» lo quita del total; al cambiarlo, suma", async () => {
    const s = await tech("2026-12-08", { kinds: [...Array(6).fill("WARMUP"), ...Array(4).fill("APPROACH"), ...Array(8).fill("FULL")] });
    // Sin configurar: todo suma (como antes) y no hay tope aunque haya regla
    await ar.upsertRule(userId, { key: "tope-sesion", kind: "throw-cap-session", enabled: true, params: { max: 10 } });
    expect((await rules.throwWeeks(userId, TODAY, 1)).weeks[0].throws).toBe(18);
    expect((await rules.throwCapForSession(userId, s.id, "2026-12-08")).hits).toEqual([]);
    expect(await rules.rulesToday(userId, TODAY)).toEqual([]);

    await prefs.updatePrefs(userId, { throwCount: { kinds: ["FULL", "APPROACH"] } });
    const w = (await rules.throwWeeks(userId, TODAY, 1)).weeks[0];
    expect(w.throws).toBe(12);
    expect(w.byKind).toMatchObject({ WARMUP: 6, APPROACH: 4, FULL: 8 });
    const hit = await rules.throwCapForSession(userId, s.id, "2026-12-08");
    expect(hit.hits.map((h) => [h.kind, h.value])).toEqual([["throw-cap-session", 12]]);
    expect((await rules.rulesToday(userId, TODAY)).map((a) => a.id)).toEqual(["tope-sesion"]);

    await prefs.updatePrefs(userId, { throwCount: { kinds: ["FULL", "APPROACH", "WARMUP"] } });
    expect((await rules.throwWeeks(userId, TODAY, 1)).weeks[0].throws).toBe(18);
    await ar.deleteRule(userId, "tope-sesion");
  });

  it("tope semanal: el aviso sale en la sesión con la que la semana lo pasa, no en las anteriores", async () => {
    await prefs.updatePrefs(userId, { throwCount: { kinds: ["FULL"] } });
    await ar.upsertRule(userId, { key: "tope-semana", kind: "throw-cap-week", enabled: true, params: { max: 10 } });
    const second = await tech("2026-12-10", { kinds: [], quick: { FULL: 5, WARMUP: 20 } });
    const first = (await prisma.trainingSession.findFirst({ where: { userId, date: new Date("2026-12-08") } }))!;
    expect((await rules.throwCapForSession(userId, first.id, "2026-12-08")).hits).toEqual([]);
    const h = await rules.throwCapForSession(userId, second.id, "2026-12-10");
    expect(h.hits.map((x) => [x.kind, x.value, x.max])).toEqual([["throw-cap-week", 13, 10]]);
    expect((await rules.throwWeeks(userId, TODAY, 1)).cap).toBe(10);
    await ar.deleteRule(userId, "tope-semana");
  });

  it("desgaste: cuenta todo (también el calentamiento) y por el peso de cada intento", async () => {
    await equipment.createEquipment(userId, { name: "Jabalina 600", kind: "JAVELIN", implementWeightG: 600 } as never);
    await tech("2026-12-09", { kinds: ["WARMUP", "FULL", "FULL"], weights: [600, 600, null] });
    const list = await equipment.listEquipment(userId, TODAY);
    const j800 = list.find((e) => e.implementWeightG === 800)!;
    const j600 = list.find((e) => e.implementWeightG === 600)!;
    // 800: 16 antiguos + 18 (sesión del 8) + 25 (recuento rápido) + 1 (intento sin peso propio)
    expect(j800.state.uses).toBe(16 + 18 + 25 + 1);
    expect(j600.state.uses).toBe(2);
  });
});
