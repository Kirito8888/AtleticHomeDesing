// v3.29.1 · El planificador: una tarea rota no para las demás, el informe semanal con IA local y el texto de los avisos.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const reports: string[] = [];
let userId = "";
vi.mock("@/lib/ai/coach", () => ({
  generateWeeklyCoachReport: async (id: string) => {
    if (id !== userId) throw new Error("de otro test"); // sin aviso: no se toca a las personas de otros ficheros
    reports.push(id);
  },
}));
const over: Partial<import("@/lib/env").Env> = {};
vi.mock("@/lib/env", async (orig) => {
  const real = await orig<typeof import("@/lib/env")>();
  return { ...real, env: () => ({ ...real.env(), GEMINI_API_KEY: undefined, LOCAL_AI_BASE_URL: undefined, LOCAL_AI_ONLY: false, ...over }) };
});
const health = { ok: true };
vi.mock("@/lib/ai/local", async (orig) => ({ ...(await orig<typeof import("@/lib/ai/local")>()), localHealthy: async () => health.ok }));
const telegram: string[] = [];
vi.mock("@/lib/admin/telegram", async (orig) => ({
  ...(await orig<typeof import("@/lib/admin/telegram")>()),
  sendTelegram: async (_chat: string, text: string) => (telegram.push(text), true),
}));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("tareas del planificador (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let sched: typeof import("./scheduler");
  let dates: typeof import("@/lib/dates");
  const t = testStamp();

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    prisma = (await import("@/lib/prisma")).prisma;
    dates = await import("@/lib/dates");
    sched = await import("./scheduler");
    const lastWeek = dates.addDays(dates.startOfIsoWeek(dates.today()), -5);
    userId = (await prisma.user.create({ data: { email: `sj-${t}@test.dev`, aiConsentAt: new Date(), trainingSessions: { create: { date: lastWeek, type: "TRACK", status: "COMPLETED" } } } })).id;
  });
  beforeEach(() => {
    reports.length = 0;
    telegram.length = 0;
    health.ok = true;
    for (const k of Object.keys(over)) delete over[k as keyof typeof over];
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("una tarea que falla no lanza: la siguiente de la pasada se ejecuta", async () => {
    const done: string[] = [];
    await sched.job(`rota-${t}`, async () => {
      throw new Error("rota");
    });
    await sched.job(`sana-${t}`, async () => void done.push("sana"));
    expect(done).toEqual(["sana"]);
  });

  it("informe semanal: con IA local no hace falta clave propia; sin ninguna IA, no se genera", async () => {
    await sched.runWeeklyCoachJob();
    expect(reports).not.toContain(userId);
    over.LOCAL_AI_BASE_URL = "http://127.0.0.1:9/v1";
    await sched.runWeeklyCoachJob();
    expect(reports).toContain(userId);
  });

  it("informe semanal: solo IA local y apagada, se deja para la siguiente pasada", async () => {
    Object.assign(over, { LOCAL_AI_BASE_URL: "http://127.0.0.1:9/v1", LOCAL_AI_ONLY: true });
    health.ok = false;
    expect(await sched.runWeeklyCoachJob()).toBe(0);
    expect(reports).toEqual([]);
  });

  it("un aviso de salud pospuesto sigue siendo genérico por Telegram; uno normal, no", async () => {
    const { notifyOnce, runSnoozedJob } = await import("@/lib/push/service");
    await prisma.telegramLink.create({ data: { userId, chatId: `c-${t}` } });
    await notifyOnce(userId, `appt:${t}`, { title: "Atlenza", body: "Mañana: Fisio a las 18:00.", url: "/recovery/health", tag: `appt-${t}` });
    await notifyOnce(userId, `digest:${t}`, { title: "Tu día", body: "1 sesión planificada", url: "/training", tag: "digest" });
    telegram.length = 0;
    await prisma.notificationLog.updateMany({ where: { userId, key: { in: [`appt:${t}`, `digest:${t}`] } }, data: { snoozeUntil: new Date(Date.now() - 1000) } });
    await runSnoozedJob();
    expect(telegram).toHaveLength(2);
    expect(telegram.join("\n")).not.toMatch(/Fisio/);
    expect(telegram.join("\n")).toMatch(/1 sesión planificada/);
  });
});
