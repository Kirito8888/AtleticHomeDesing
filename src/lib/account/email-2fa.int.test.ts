// NC0 · Cambiar el email con 2FA exige también el segundo factor; mensaje único si algo falla.
import { randomBytes } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("server-only", () => ({}));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const KEY = randomBytes(32).toString("base64");
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // «12345678901234567890»
const PASSWORD = "contraseña-de-prueba-123";
const CODE_T = 1111111111; // 050471

describe.skipIf(!HAS_DB)("cambiar email con 2FA (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let totp: typeof import("@/lib/security/totp");
  let seal: typeof import("@/lib/security/secret-box").seal;
  let hashPassword: typeof import("@/lib/auth/password").hashPassword;
  const t = Date.now();
  const ids: string[] = [];
  const at = (sec: number) => vi.useFakeTimers({ toFake: ["Date"], now: sec * 1000 });

  async function user(label: string, withTotp: boolean) {
    const u = await prisma.user.create({
      data: {
        email: `em2fa-${label}-${t}@test.dev`,
        passwordHash: await hashPassword(PASSWORD),
        ...(withTotp ? { totpSecret: seal(SECRET, KEY), totpEnabledAt: new Date() } : {}),
      },
    });
    ids.push(u.id);
    return u;
  }
  const emailOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id }, select: { email: true } })).email;

  beforeAll(async () => {
    process.env.TOTP_ENCRYPTION_KEY = KEY;
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    totp = await import("@/lib/security/totp");
    seal = (await import("@/lib/security/secret-box")).seal;
    hashPassword = (await import("@/lib/auth/password")).hashPassword;
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });

  it("sin 2FA basta la contraseña", async () => {
    const u = await user("plain", false);
    await svc.changeEmail(u.id, PASSWORD, `nuevo-plain-${t}@test.dev`);
    expect(await emailOf(u.id)).toBe(`nuevo-plain-${t}@test.dev`);
  });

  it("con 2FA: contraseña mal, sin código y código malo dan el mismo 403 y no cambian nada", async () => {
    const u = await user("bad", true);
    const original = u.email;
    at(CODE_T);
    // perezosas: si se crearan todas a la vez, las que rechazan antes de que se espere salen como «unhandled»
    const fails = [
      () => svc.changeEmail(u.id, "mala-contraseña", `x1-${t}@test.dev`, {}, { code: "050471" }),
      () => svc.changeEmail(u.id, PASSWORD, `x2-${t}@test.dev`, {}, {}),
      () => svc.changeEmail(u.id, PASSWORD, `x3-${t}@test.dev`, {}, { code: "000000" }),
    ];
    for (const f of fails) await expect(f()).rejects.toMatchObject({ status: 403, message: svc.REAUTH_FAILED });
    expect(await emailOf(u.id)).toBe(original);
  });

  it("con 2FA: contraseña + TOTP cambia el email y cierra sesiones; el código no se reutiliza", async () => {
    const u = await user("ok", true);
    at(CODE_T);
    await svc.changeEmail(u.id, PASSWORD, `ok-${t}@test.dev`, {}, { code: "050471" });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { email: true, sessionVersion: true } });
    expect(after.email).toBe(`ok-${t}@test.dev`);
    expect(after.sessionVersion).toBe(u.sessionVersion + 1);
    await expect(svc.changeEmail(u.id, PASSWORD, `ok2-${t}@test.dev`, {}, { code: "050471" })).rejects.toMatchObject({ status: 403, message: svc.REAUTH_FAILED });
  });

  it("con 2FA: un código de recuperación vale una vez", async () => {
    const u = await user("rec", true);
    const [rc] = await totp.regenerateRecoveryCodes(u.id);
    await svc.changeEmail(u.id, PASSWORD, `rec-${t}@test.dev`, {}, { code: rc });
    expect(await emailOf(u.id)).toBe(`rec-${t}@test.dev`);
    await expect(svc.changeEmail(u.id, PASSWORD, `rec2-${t}@test.dev`, {}, { code: rc })).rejects.toMatchObject({ status: 403, message: svc.REAUTH_FAILED });
  });

  it("el límite de intentos del segundo factor corta con 429", async () => {
    const u = await user("rate", true);
    at(CODE_T);
    for (let i = 0; i < 5; i++) await svc.changeEmail(u.id, PASSWORD, `r${i}-${t}@test.dev`, {}, { code: "000000" }).catch(() => undefined);
    await expect(svc.changeEmail(u.id, PASSWORD, `r9-${t}@test.dev`, {}, { code: "000000" })).rejects.toMatchObject({ status: 429 });
  });
});
