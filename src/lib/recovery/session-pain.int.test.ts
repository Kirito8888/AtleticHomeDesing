// v3.8 AT6 · dolor por sesión con BD real (datos sintéticos): cifrado, otra cuenta 404, idempotencia de la bandeja, aviso
// push una vez (el silencio no gasta la clave y se reintenta; otra cuenta, art. 18 e importadas no), reglas por momento,
// escalón de AT2 con los tres momentos, editar la sesión conserva dolor y hora de cierre, exportación solo con sensitive=1.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL) && Boolean(process.env.TOTP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY);
const H = 3600e3;

describe.skipIf(!HAS_DB)("dolor por sesión (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let morning: typeof import("./morning-service");
  let svc: typeof import("./session-pain-service");
  let follow: typeof import("./session-pain-followup");
  let step: typeof import("./return-step-service");
  let proto: typeof import("./protocol-service");
  let alerts: typeof import("@/lib/rules/alerts-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  let close: typeof import("@/lib/training/close-service");
  let dates: typeof import("@/lib/dates");
  const t = testStamp();
  const u: Record<string, string> = {};
  const z: Record<string, string> = {};
  const mail = (k: string) => `${k}-${t}@test.dev`;
  const sent: Array<{ endpoint: string; msg: { title: string; body?: string; url?: string } }> = [];
  const fake = async (s: { endpoint: string }, msg: { title: string; body?: string; url?: string }) => {
    sent.push({ endpoint: s.endpoint, msg });
    return { ok: true as const };
  };
  // 11:00Z = 12:00 en Madrid en diciembre
  const closedAt = new Date("2026-12-10T08:00:00Z");
  const made = async (user: string, extra: Record<string, unknown> = {}) =>
    prisma.trainingSession.create({ data: { userId: user, date: dates.dateOnly("2026-12-10"), type: "STRENGTH", status: "COMPLETED", closedAt, ...extra } });

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    process.env.VAPID_PUBLIC_KEY = "x";
    process.env.VAPID_PRIVATE_KEY = "x";
    process.env.VAPID_SUBJECT = "mailto:a@b.dev";
    prisma = (await import("@/lib/prisma")).prisma;
    morning = await import("./morning-service");
    svc = await import("./session-pain-service");
    follow = await import("./session-pain-followup");
    step = await import("./return-step-service");
    proto = await import("./protocol-service");
    alerts = await import("@/lib/rules/alerts-service");
    ar = await import("@/lib/rules/athlete-rules-service");
    close = await import("@/lib/training/close-service");
    dates = await import("@/lib/dates");
    const prefsOn = { painFollowUp: { hour: true, nextDay: true } };
    for (const k of ["a", "b", "off", "quiet", "restr", "strava"]) {
      u[k] = (
        await prisma.user.create({
          data: {
            email: mail(k),
            processingRestrictedAt: k === "restr" ? new Date() : null,
            athleteProfile: { create: { prefs: k === "off" ? {} : k === "quiet" ? { ...prefsOn, quietHours: { from: "10:00", to: "14:00" } } : prefsOn } },
            pushSubscriptions: { create: { endpoint: `https://push.test/${k}-${t}`, p256dh: "p", auth: "a" } },
          },
        })
      ).id;
      z[k] = (await morning.createZone(u[k], { name: `Zona ${k}`, side: "none", days: [1], area: "KNEE" })).id;
    }
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("guarda cifrado: sin zonas, valores ni nada en claro; solo sesión, momento y fecha", async () => {
    const s = await made(u.a);
    await svc.savePain(u.a, { sessionId: s.id, moment: "DURING", zones: { [z.a]: 6 }, savedAt: 1000, clientKey: "clave-sintetica-1" });
    const row = await prisma.sessionPain.findFirstOrThrow({ where: { sessionId: s.id } });
    expect(row.data.startsWith("v1:")).toBe(true);
    expect(row.data).not.toMatch(/Zona|["{]/);
    expect(await svc.painForSession(u.a, s.id)).toEqual({ DURING: { [z.a]: 6 } });
  });

  it("idempotente: la misma clave no se aplica dos veces y un envío antiguo no pisa uno nuevo", async () => {
    const s = await made(u.a);
    const ok = await svc.savePain(u.a, { sessionId: s.id, moment: "HOUR", zones: { [z.a]: 3 }, savedAt: 2000, clientKey: "clave-sintetica-2" });
    expect(ok.applied).toBe(true);
    expect((await svc.savePain(u.a, { sessionId: s.id, moment: "HOUR", zones: { [z.a]: 9 }, savedAt: 2000, clientKey: "clave-sintetica-2" })).applied).toBe(false);
    expect((await svc.savePain(u.a, { sessionId: s.id, moment: "HOUR", zones: { [z.a]: 9 }, savedAt: 1500, clientKey: "clave-sintetica-vieja" })).applied).toBe(false);
    expect((await svc.painForSession(u.a, s.id)).HOUR).toEqual({ [z.a]: 3 });
    expect(await prisma.sessionPain.count({ where: { sessionId: s.id } })).toBe(1);
  });

  it("otra cuenta: sesión ajena y zona ajena dan 404; nunca lee lo de otra", async () => {
    const s = await made(u.a);
    await expect(svc.savePain(u.b, { sessionId: s.id, moment: "HOUR", zones: { [z.b]: 2 } })).rejects.toMatchObject({ status: 404 });
    const mine = await made(u.b);
    await expect(svc.savePain(u.b, { sessionId: mine.id, moment: "HOUR", zones: { [z.a]: 2 } })).rejects.toMatchObject({ status: 404 });
    expect(await svc.painForSession(u.b, s.id)).toEqual({});
    // una planificada o importada de Strava tampoco admite dolor
    const planned = await made(u.a, { status: "PLANNED", closedAt: null });
    await expect(svc.savePain(u.a, { sessionId: planned.id, moment: "HOUR", zones: {} })).rejects.toMatchObject({ status: 404 });
    const strava = await made(u.a, { source: "STRAVA", externalId: `x-${t}` });
    await expect(svc.savePain(u.a, { sessionId: strava.id, moment: "HOUR", zones: {} })).rejects.toMatchObject({ status: 404 });
  });

  it("aviso: una vez por sesión y momento; el texto es genérico y la URL abre la hoja", async () => {
    const s = await made(u.a);
    const at = new Date(closedAt.getTime() + 2 * H);
    sent.length = 0;
    const n1 = await follow.runSessionPainFollowUp(at, fake as never);
    expect(n1).toBeGreaterThanOrEqual(1);
    const mine = sent.filter((x) => x.endpoint.includes(`/a-${t}`));
    expect(mine.length).toBeGreaterThanOrEqual(1);
    for (const m of mine) expect(`${m.msg.title} ${m.msg.body}`).not.toMatch(/\d|dolor|Zona|lesi/i);
    expect(mine.some((m) => m.msg.url === `/training/${s.id}/dolor?m=hora`)).toBe(true);
    expect(await prisma.notificationLog.count({ where: { userId: u.a, key: `session-pain:${s.id}:hour` } })).toBe(1);
    // segunda pasada: nada nuevo
    const before = sent.length;
    await follow.runSessionPainFollowUp(at, fake as never);
    expect(sent.length).toBe(before);
    // al día siguiente: el segundo aviso, también una vez
    const next = new Date(closedAt.getTime() + 25 * H);
    await follow.runSessionPainFollowUp(next, fake as never);
    await follow.runSessionPainFollowUp(next, fake as never);
    expect(await prisma.notificationLog.count({ where: { userId: u.a, key: `session-pain:${s.id}:next-day` } })).toBe(1);
  });

  it("si ya anotó ese momento, no se le avisa", async () => {
    const s = await made(u.a, { closedAt: new Date(closedAt.getTime() - 3 * H) });
    await svc.savePain(u.a, { sessionId: s.id, moment: "HOUR", zones: { [z.a]: 0 } });
    await follow.runSessionPainFollowUp(new Date(closedAt.getTime() - 3 * H + 2 * H), fake as never);
    expect(await prisma.notificationLog.count({ where: { key: `session-pain:${s.id}:hour` } })).toBe(0);
  });

  it("en horas de silencio no se envía ni se gasta la clave: se reintenta al salir, mientras siga en ventana", async () => {
    const s = await made(u.quiet, { closedAt: new Date("2026-12-10T09:30:00Z") });
    const key = `session-pain:${s.id}:hour`;
    // 11:00Z = 12:00 Madrid: dentro de 10:00-14:00
    await follow.runSessionPainFollowUp(new Date("2026-12-10T11:00:00Z"), fake as never);
    expect(await prisma.notificationLog.count({ where: { key } })).toBe(0);
    // 14:00Z = 15:00 Madrid: ya fuera del silencio (la ventana de 12 h sigue abierta)
    await follow.runSessionPainFollowUp(new Date("2026-12-10T14:00:00Z"), fake as never);
    expect(await prisma.notificationLog.count({ where: { key } })).toBe(1);
  });

  it("otra cuenta no recibe: sin opt-in, con tratamiento limitado o con la sesión importada no hay aviso", async () => {
    const off = await made(u.off);
    const restr = await made(u.restr);
    const strava = await made(u.strava, { source: "STRAVA", externalId: `y-${t}` });
    const at = new Date(closedAt.getTime() + 2 * H);
    await follow.runSessionPainFollowUp(at, fake as never);
    for (const s of [off, restr, strava]) expect(await prisma.notificationLog.count({ where: { key: { startsWith: `session-pain:${s.id}` } } })).toBe(0);
    // y el aviso de la sesión de «a» nunca llega a «b» (ni al revés): cada clave lleva su sesión y su dueña
    const aSessions = (await prisma.trainingSession.findMany({ where: { userId: u.a }, select: { id: true } })).map((x) => x.id);
    const bLogs = await prisma.notificationLog.findMany({ where: { userId: u.b, key: { startsWith: "session-pain:" } }, select: { key: true } });
    for (const l of bLogs) expect(aSessions.some((id) => l.key.includes(id))).toBe(false);
  });

  it("regla `session-pain`: avisa solo en los momentos marcados y sin dato no avisa", async () => {
    const today = dates.toIsoDay(dates.today());
    const s = await prisma.trainingSession.create({ data: { userId: u.b, date: dates.today(), type: "STRENGTH", status: "COMPLETED", closedAt: new Date() } });
    await ar.upsertRule(u.b, { key: "dolor-sesion", kind: "session-pain", enabled: true, params: { zone: z.b, max: 3, during: false, hour: false, nextDay: true } });
    expect((await alerts.rulesToday(u.b, today)).filter((a) => a.kind === "session-pain")).toEqual([]);
    await svc.savePain(u.b, { sessionId: s.id, moment: "HOUR", zones: { [z.b]: 8 } });
    expect((await alerts.rulesToday(u.b, today)).filter((a) => a.kind === "session-pain")).toEqual([]); // la hora no está marcada
    await svc.savePain(u.b, { sessionId: s.id, moment: "NEXT_DAY", zones: { [z.b]: 7 } });
    const a = (await alerts.rulesToday(u.b, today)).filter((x) => x.kind === "session-pain");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ scope: "pain", publicTitle: "Zona b: dolor por encima del umbral tras una sesión" });
    expect(a[0].title).toContain("7/10");
  });

  it("escalón de AT2: el dolor al día siguiente de la zona ligada a la lesión hace repetir la fase", async () => {
    const injury = await prisma.injury.create({ data: { userId: u.a, area: "KNEE", pain: 0, startedOn: dates.addDays(dates.today(), -30) } });
    await proto.startProtocol(u.a, injury.id);
    await prisma.returnProtocol.update({ where: { injuryId: injury.id }, data: { phases: [{ name: "A", maxPain: 2, criteria: [{ text: "x", done: true }], advanceAfter: 1 }, { name: "B", maxPain: 2, criteria: [] }], createdAt: dates.addDays(dates.today(), -20) } });
    const s = await prisma.trainingSession.create({ data: { userId: u.a, date: dates.addDays(dates.today(), -1), type: "STRENGTH", status: "COMPLETED", closedAt: new Date() } });
    expect((await step.returnProposal(u.a, injury.id))?.step.kind).toBe("advance"); // sin dato de AT6 ni feelings: como siempre
    await svc.savePain(u.a, { sessionId: s.id, moment: "DURING", zones: { [z.a]: 1 } });
    expect((await step.returnProposal(u.a, injury.id))?.step.kind).toBe("advance");
    await svc.savePain(u.a, { sessionId: s.id, moment: "NEXT_DAY", zones: { [z.a]: 6 } });
    const p = await step.returnProposal(u.a, injury.id);
    expect(p?.step).toMatchObject({ kind: "repeat", from: 0, to: 0 });
    expect(p?.step.reason).toContain("dolor 6");
  });

  it("editar la sesión (se borra y recrea con el mismo id) conserva el dolor y la hora de cierre; cerrar dos veces no la rehace", async () => {
    const s = await prisma.trainingSession.create({ data: { userId: u.a, date: dates.today(), type: "STRENGTH", status: "PLANNED", title: "Plan sintético" } });
    const body = { date: dates.toIsoDay(dates.today()), type: "STRENGTH", discipline: "STRENGTH", status: "COMPLETED", title: "Hecha", sessionRpe: 6, tags: [], strength: { sets: [{ exerciseId: (await prisma.exercise.findFirstOrThrow()).id, reps: 5, weightKg: 50, isWarmup: false }] } };
    const r1 = await close.closeSession(u.a, s.id, { session: body, zones: { [z.a]: 2 }, savedAt: 5000, clientKey: "clave-cierre-1" });
    expect(r1).toMatchObject({ ok: true, painApplied: true });
    const closed = await prisma.trainingSession.findUniqueOrThrow({ where: { id: s.id } });
    expect(closed.status).toBe("COMPLETED");
    expect(closed.closedAt).not.toBeNull();
    // reenvío de la bandeja con la misma clave: ni rehace la sesión ni duplica el dolor
    const r2 = await close.closeSession(u.a, s.id, { session: body, zones: { [z.a]: 2 }, savedAt: 5000, clientKey: "clave-cierre-1" });
    expect(r2.painApplied).toBe(false);
    expect(await prisma.sessionPain.count({ where: { sessionId: s.id } })).toBe(1);
    // editar después (PATCH): mismo id, el dolor sigue y `closedAt` no cambia
    const { updateTrainingSession } = await import("@/lib/training/service");
    await updateTrainingSession(u.a, s.id, { ...body, title: "Editada" } as never);
    const after = await prisma.trainingSession.findUniqueOrThrow({ where: { id: s.id } });
    expect(after.closedAt?.getTime()).toBe(closed.closedAt?.getTime());
    expect((await svc.painForSession(u.a, s.id)).DURING).toEqual({ [z.a]: 2 });
    // la sesión de otra cuenta: 404
    await expect(close.closeSession(u.b, s.id, { session: body, zones: {} })).rejects.toMatchObject({ status: 404 });
  });

  it("el dolor de sesiones borradas (fuera de la papelera) se purga; el de sesiones vivas no", async () => {
    const s = await made(u.a);
    await svc.savePain(u.a, { sessionId: s.id, moment: "HOUR", zones: { [z.a]: 1 } });
    const gone = await made(u.a);
    await svc.savePain(u.a, { sessionId: gone.id, moment: "HOUR", zones: { [z.a]: 1 } });
    await prisma.trainingSession.delete({ where: { id: gone.id } });
    await prisma.sessionPain.updateMany({ where: { sessionId: { in: [s.id, gone.id] } }, data: { createdAt: new Date(Date.now() - 10 * 24 * H) } });
    await svc.purgeOrphanPain();
    expect(await prisma.sessionPain.count({ where: { sessionId: s.id } })).toBe(1);
    expect(await prisma.sessionPain.count({ where: { sessionId: gone.id } })).toBe(0);
  });

  it("exportación: solo con sensitive=1 y con los nombres de zona descifrados", async () => {
    const { exportAccount } = await import("@/lib/account/service");
    const plain = JSON.parse(JSON.stringify(await exportAccount(u.a)));
    expect(Object.keys(plain.recovery)).not.toContain("sessionPain");
    const full = JSON.parse(JSON.stringify(await exportAccount(u.a, { modules: ["recovery"], sensitive: true })));
    expect(full.recovery.sessionPain.length).toBeGreaterThan(0);
    expect(JSON.stringify(full.recovery.sessionPain)).toContain("Zona a");
  });
});
