// v3.8 AT5 · Control de la mañana con BD real (datos sintéticos): cifrado, otra cuenta 404, entrenadora solo con
// RECOVERY + COACH_RECOVERY, idempotencia de la bandeja sin red, VFC en rMSSD (nunca SDNN), reglas y exportación.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { NextRequest } from "next/server";

import { testStamp } from "@/test/stamp";

vi.mock("server-only", () => ({}));
const session: { current: { id: string; role: "ATHLETE" } | null } = { current: null };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => session.current }));

const HAS_DB = Boolean(process.env.DATABASE_URL) && Boolean(process.env.TOTP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY);

describe.skipIf(!HAS_DB)("control de la mañana (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./morning-service");
  let alerts: typeof import("@/lib/rules/alerts-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  let resolveAthleteId: typeof import("@/lib/auth/session").resolveAthleteId;
  const t = testStamp();
  let a: string;
  let b: string;
  let coach: string;
  let day: string;
  let z1: string;
  let z2: string;
  let z3: string;
  let s1: string;

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./morning-service");
    alerts = await import("@/lib/rules/alerts-service");
    ar = await import("@/lib/rules/athlete-rules-service");
    resolveAthleteId = (await import("@/lib/auth/session")).resolveAthleteId;
    const { toIsoDay, today } = await import("@/lib/dates");
    day = toIsoDay(today());
    a = (await prisma.user.create({ data: { email: `mn-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `mn-b-${t}@test.dev` } })).id;
    coach = (await prisma.user.create({ data: { email: `mn-c-${t}@test.dev`, role: "COACH" } })).id;
    const all = [1, 2, 3, 4, 5, 6, 7];
    z1 = (await svc.createZone(a, { name: "Zona sintética A", side: "left", days: all })).id;
    z2 = (await svc.createZone(a, { name: "Zona sintética B", side: "none", days: all })).id;
    z3 = (await svc.createZone(a, { name: "Zona sintética C", side: "both", days: [1] })).id;
    s1 = (await svc.createSymptom(a, { name: "Síntoma sintético", days: all })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("guarda cifrado: ni nombres, ni lado, ni dolor, ni nota en claro; solo la fecha", async () => {
    await svc.saveMorning(a, { date: day, zones: { [z1]: 6, [z2]: 2, [z3]: 0 }, symptoms: { [s1]: true }, hrv: [60, 64, 65], note: "Nota sintética", savedAt: 1000, clientKey: "clave-sintetica-1" });
    const rows = [
      ...(await prisma.bodyZone.findMany({ where: { userId: a } })).map((r) => r.data),
      ...(await prisma.morningSymptom.findMany({ where: { userId: a } })).map((r) => r.data),
      ...(await prisma.morningCheck.findMany({ where: { userId: a } })).map((r) => r.data),
    ];
    expect(rows).toHaveLength(5);
    for (const raw of rows) {
      expect(raw.startsWith("v1:")).toBe(true);
      expect(raw).not.toMatch(/sintétic|Nota|["{]/); // base64: ni texto ni JSON
    }
    expect(await prisma.consent.count({ where: { userId: a, purpose: "HEALTH" } })).toBe(0); // v3.15: el servicio nunca lo anota solo
    const v = await svc.morningView(a, day);
    expect(v.check).toMatchObject({ zones: { [z1]: 6, [z2]: 2, [z3]: 0 }, symptoms: { [s1]: true }, hrv: [60, 64, 65], hrvMean: 63, note: "Nota sintética" });
    expect(v.zones.map((z) => z.name)).toEqual(["Zona sintética A", "Zona sintética B", "Zona sintética C"]);
  });

  it("VFC por series: la media va a hrvRmssdMs y nunca a hrvSdnnMs; sin lecturas se quita la que puso el control", async () => {
    const { dateOnly } = await import("@/lib/dates");
    const m = await prisma.recoveryMetrics.findUniqueOrThrow({ where: { userId_date: { userId: a, date: dateOnly(day) } } });
    expect(m.hrvRmssdMs).toBe(63);
    expect(m.hrvSdnnMs).toBeNull();
    await svc.saveMorning(a, { date: day, zones: { [z1]: 6, [z2]: 2 }, symptoms: { [s1]: true }, hrv: [], note: "", savedAt: 2000 });
    expect((await prisma.recoveryMetrics.findUniqueOrThrow({ where: { userId_date: { userId: a, date: dateOnly(day) } } })).hrvRmssdMs).toBeNull();
    await svc.saveMorning(a, { date: day, zones: { [z1]: 6, [z2]: 2 }, symptoms: { [s1]: true }, hrv: [70, 72], note: "", savedAt: 3000, clientKey: "clave-sintetica-3" });
    expect((await prisma.recoveryMetrics.findUniqueOrThrow({ where: { userId_date: { userId: a, date: dateOnly(day) } } })).hrvRmssdMs).toBe(71);
  });

  it("bandeja sin red: reenviar la misma clave no cambia nada y un envío antiguo no pisa el nuevo", async () => {
    const again = await svc.saveMorning(a, { date: day, zones: { [z1]: 1 }, hrv: [], savedAt: 3000, clientKey: "clave-sintetica-3" });
    expect(again.applied).toBe(false);
    const old = await svc.saveMorning(a, { date: day, zones: { [z1]: 1 }, hrv: [], savedAt: 1500, clientKey: "clave-sintetica-vieja" });
    expect(old.applied).toBe(false);
    expect((await svc.morningView(a, day)).check?.zones[z1]).toBe(6);
    expect(await prisma.morningCheck.count({ where: { userId: a } })).toBe(1);
  });

  it("otra cuenta: no ve nada y lo ajeno da 404 (zona, síntoma o anotar con zonas ajenas)", async () => {
    expect(await svc.listZones(b)).toEqual([]);
    expect((await svc.morningView(b, day)).check).toBeNull();
    await expect(svc.updateZone(b, z1, { name: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteZone(b, z1)).rejects.toMatchObject({ status: 404 });
    await expect(svc.updateSymptom(b, s1, { archived: true })).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteSymptom(b, s1)).rejects.toMatchObject({ status: 404 });
    await expect(svc.saveMorning(b, { date: day, zones: { [z1]: 3 } })).rejects.toMatchObject({ status: 404 });
    await expect(svc.saveMorning(b, { date: day, symptoms: { [s1]: true } })).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteMorning(b, day)).rejects.toMatchObject({ status: 404 });
    expect((await svc.listZones(a)).find((z) => z.id === z1)?.name).toBe("Zona sintética A");
  });

  it("rutas [id]: otra cuenta recibe 404", async () => {
    const zr = await import("@/app/api/recovery/morning/zones/[id]/route");
    const sr = await import("@/app/api/recovery/morning/symptoms/[id]/route");
    session.current = { id: b, role: "ATHLETE" };
    const req = (m: string) => new NextRequest(new URL("/api/recovery/morning/zones/x", "http://localhost:3000"), { method: m, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: m === "PATCH" ? JSON.stringify({ name: "x" }) : undefined });
    try {
      expect((await zr.PATCH(req("PATCH") as never, { params: Promise.resolve({ id: z1 }) })).status).toBe(404);
      expect((await zr.DELETE(req("DELETE") as never, { params: Promise.resolve({ id: z1 }) })).status).toBe(404);
      expect((await sr.PATCH(req("PATCH") as never, { params: Promise.resolve({ id: s1 }) })).status).toBe(404);
      expect((await sr.DELETE(req("DELETE") as never, { params: Promise.resolve({ id: s1 }) })).status).toBe(404);
    } finally {
      session.current = null;
    }
    expect(await prisma.bodyZone.count({ where: { id: z1 } })).toBe(1);
  });

  it("entrenadora: con RECOVERY pero sin COACH_RECOVERY → 403; con el consentimiento, lee", async () => {
    await prisma.coachAthlete.create({ data: { coachId: coach, athleteId: a, status: "ACTIVE", scopes: ["SESSIONS", "LOAD", "RECOVERY"] } });
    const viewer = { id: coach, role: "COACH" } as never;
    await expect(resolveAthleteId(viewer, a, "RECOVERY")).rejects.toMatchObject({ status: 403 });
    await prisma.consent.create({ data: { userId: a, purpose: "COACH_RECOVERY", version: "2026-11-14", granted: true } });
    expect(await resolveAthleteId(viewer, a, "RECOVERY")).toBe(a);
  });

  it("las reglas de AT1 leen las zonas nuevas: «zona > n» avisa con el dato", async () => {
    expect(await alerts.rulesToday(a, day)).toEqual([]); // sin regla activa, nada
    await ar.upsertRule(a, { key: "zona-propia", kind: "zone-pain", enabled: true, params: { zone: z1, max: 4, repeat: false } });
    await ar.upsertRule(a, { key: "sintoma-propio", kind: "zone-symptom", enabled: true, params: { symptom: s1 } });
    await ar.upsertRule(a, { key: "zona-baja", kind: "zone-pain", enabled: true, params: { zone: z2, max: 4, repeat: false } });
    const out = await alerts.rulesToday(a, day);
    expect(out.map((x) => x.id).sort()).toEqual(["sintoma-propio", "zona-propia"]);
    expect(out.find((x) => x.id === "zona-propia")?.title).toBe("Zona sintética A (izq.) 6/10");
    // otra cuenta con la misma regla (id ajeno) no ve nada
    await ar.upsertRule(b, { key: "zona-ajena", kind: "zone-pain", enabled: true, params: { zone: z1, max: 0, repeat: false } });
    expect(await alerts.rulesToday(b, day)).toEqual([]);
  });

  it("la IA no lo recibe: el resumen de entrenamiento no lleva zonas ni síntomas", async () => {
    const { loadRuleInputs } = await import("@/lib/rules/rules-service");
    const inp = await loadRuleInputs(a, day);
    expect(JSON.stringify(inp)).not.toMatch(/zones|symptoms|sintétic/);
  });

  it("exportación: solo con sensitive=1 y con los nombres descifrados", async () => {
    const { exportAccount } = await import("@/lib/account/service");
    const plain = JSON.stringify(await exportAccount(a, { modules: ["recovery"], sensitive: false }));
    expect(plain).not.toMatch(/morningChecks|Zona sintética/);
    const full = (await exportAccount(a, { modules: ["recovery"], sensitive: true })) as { recovery: { morningChecks: { zones: { name: string }[]; checks: { zones: { zone: string; pain: number }[]; hrvMean: number }[] } } };
    expect(full.recovery.morningChecks.zones.map((z) => z.name)).toContain("Zona sintética A");
    expect(full.recovery.morningChecks.checks[0]).toMatchObject({ hrvMean: 71, zones: expect.arrayContaining([{ zone: "Zona sintética A", pain: 6 }]) });
  });

  it("máximo 20 zonas", async () => {
    for (let i = 0; i < 17; i++) await svc.createZone(a, { name: `Z${i}`, side: "none", days: [2] });
    await expect(svc.createZone(a, { name: "Una más", side: "none", days: [2] })).rejects.toMatchObject({ status: 409 });
  });
});
