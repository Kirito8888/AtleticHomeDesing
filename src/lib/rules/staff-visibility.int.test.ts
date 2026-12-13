// v3.7 AT1a · Puerta 0.4: la entrenadora o el club ven solo el título del aviso (sin umbral ni mensaje), y los de
// dolor o síntomas solo con RECOVERY + consentimiento COACH_RECOVERY. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("avisos de reglas para el staff (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./rules-service") & typeof import("./alerts-service");
  let panel: typeof import("@/lib/clubs/club-panel");
  const t = testStamp();
  let coach: { id: string; role: "COACH" };
  let withConsent: string;
  let noConsent: string;
  let orgId: string;
  let todayIso: string;

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = { ...(await import("./rules-service")), ...(await import("./alerts-service")) };
    panel = await import("@/lib/clubs/club-panel");
    const { toIsoDay, today, addDays } = await import("@/lib/dates");
    const ar = await import("./athlete-rules-service");
    todayIso = toIsoDay(today());
    coach = { id: (await prisma.user.create({ data: { email: `sv-c-${t}@test.dev`, role: "COACH" } })).id, role: "COACH" };
    const mk = async (tag: string, consent: boolean) => {
      const id = (await prisma.user.create({ data: { email: `sv-${tag}-${t}@test.dev`, name: `Atleta ${tag}` } })).id;
      if (consent) await prisma.consent.create({ data: { userId: id, purpose: "COACH_RECOVERY", version: "2026-11-14", granted: true } });
      await prisma.recoveryMetrics.create({ data: { userId: id, date: today(), squeezePain: 8 } });
      for (const d of [0, 1]) await prisma.trainingSession.create({ data: { userId: id, date: addDays(today(), -d), type: "TECHNICAL", status: "COMPLETED", technical: { create: { event: "JAVELIN", attempts: { create: [{ order: 0, markM: 30 }] } } } } });
      await ar.upsertRule(id, { key: "zona-a", kind: "pain-check", enabled: true, params: { field: "squeezePain", max: 3, repeat: false, label: "Zona A" } });
      await ar.upsertRule(id, { key: "throw-gap", kind: "throw-gap", enabled: true, params: { hours: 48 }, message: "Pauta privada sintética" });
      return id;
    };
    withConsent = await mk("a", true);
    noConsent = await mk("b", false);
    const scopes = ["SESSIONS", "LOAD", "RECOVERY"];
    const org = await prisma.organization.create({
      data: {
        name: `Club AT1a ${t}`,
        members: {
          create: [
            { userId: coach.id, role: "ADMIN", status: "ACTIVE" },
            { userId: withConsent, role: "ATHLETE", status: "ACTIVE", scopes: scopes as never },
            { userId: noConsent, role: "ATHLETE", status: "ACTIVE", scopes: scopes as never },
          ],
        },
      },
    });
    orgId = org.id;
  });
  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("la dueña ve título y mensaje completos", async () => {
    const own = await svc.rulesToday(withConsent, todayIso);
    expect(own.map((a) => a.title).sort()).toEqual(["Dos sesiones de lanzamiento con menos de 48 h", "Zona A 8/10"]);
    expect(own.find((a) => a.id === "throw-gap")!.message).toBe("Pauta privada sintética");
  });

  it("panel del club: título sin umbral, sin mensaje; sin COACH_RECOVERY no hay avisos de dolor", async () => {
    const p = await panel.loadClubPanel(coach, orgId);
    const a = p.alerts.filter((x) => x.athlete === "Atleta a");
    expect(a.map((x) => x.title).sort()).toEqual(["Dos sesiones de lanzamiento muy seguidas", "Zona A: dolor por encima del umbral"]);
    expect(a.every((x) => x.message === "")).toBe(true);
    expect(p.alerts.filter((x) => x.athlete === "Atleta b").some((x) => x.scope === "pain")).toBe(false);
    expect(JSON.stringify(p.alerts)).not.toMatch(/8\/10|48 h|Pauta privada/);
  });

  it("aunque llegue el ámbito RECOVERY, sin el consentimiento el filtro vuelve a quitar el dolor", async () => {
    const scopes = new Map([[noConsent, new Set(["RECOVERY", "LOAD"] as const)]]) as never;
    const out = (await svc.rulesTodayMany([noConsent], todayIso, { scopes })).get(noConsent)!;
    expect(out.map((x) => x.id)).toEqual(["throw-gap"]);
    expect(out[0]).toMatchObject({ title: "Dos sesiones de lanzamiento muy seguidas", message: "" });
  });
});
