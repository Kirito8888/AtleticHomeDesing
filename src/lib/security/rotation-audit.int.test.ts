// Integración con BD real (v1.7): rotación de claves de cifrado y cadena de auditoría.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const KEY_A = randomBytes(32).toString("base64");
const KEY_B = randomBytes(32).toString("base64");

describe.skipIf(!HAS_DB)("seguridad v1.7 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let userId: string;
  const saved = { ...process.env };

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    userId = (await prisma.user.create({ data: { email: `sec17-${Date.now()}@test.dev` } })).id;
  });
  afterAll(async () => {
    process.env = saved;
    await prisma.sessionPain.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("rotación: lo cifrado con la clave vieja se lee durante la rotación y pasa a la nueva", async () => {
    const { seal } = await import("./secret-box");
    await prisma.cycleProfile.create({ data: { userId, data: seal(JSON.stringify({ avgLength: 29 }), KEY_A) } });
    await prisma.healthLog.create({ data: { userId, date: new Date("2026-10-01"), data: seal(JSON.stringify({ kind: "LAB" }), KEY_A) } });

    process.env.DATA_ENCRYPTION_KEY = KEY_B;
    process.env.DATA_ENCRYPTION_KEY_PREVIOUS = KEY_A;
    vi.resetModules();
    const dk = await import("./data-key");
    const row = await prisma.cycleProfile.findUniqueOrThrow({ where: { userId } });
    expect(dk.openJson<{ avgLength: number }>(row.data).avgLength).toBe(29);

    const { reencryptAll } = await import("./rotate");
    const r = await reencryptAll();
    // (la BD de pruebas tiene filas de otras claves: solo se comprueba que esta se recifró)
    expect(r["ciclo (ajustes)"].rotated).toBeGreaterThanOrEqual(1);

    // Ya sin la clave vieja
    delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
    vi.resetModules();
    const dk2 = await import("./data-key");
    const after = await prisma.cycleProfile.findUniqueOrThrow({ where: { userId } });
    expect(dk2.openJson<{ avgLength: number }>(after.data).avgLength).toBe(29);
    const log = await prisma.healthLog.findFirstOrThrow({ where: { userId } });
    expect(dk2.openJson<{ kind: string }>(log.data).kind).toBe("LAB");
  });

  it("rotación v3.10.1: biometría, alergias, notas, control de la mañana, dolor de sesión y Strava pasan a la clave nueva", async () => {
    const { seal } = await import("./secret-box");
    const old = (v: unknown) => seal(JSON.stringify(v), KEY_A);
    const day = new Date("2026-10-02");
    const def = await prisma.biomarkerDef.create({ data: { userId, data: old({ name: "sintético" }) } });
    await prisma.biomarkerEntry.create({ data: { userId, defId: def.id, date: day, data: old({ value: 1 }) } });
    await prisma.allergyProfile.create({ data: { userId, data: old({ items: [] }) } });
    await prisma.proClientNote.create({ data: { authorId: userId, clientId: userId, data: old({ text: "nota" }) } });
    await prisma.bodyZone.create({ data: { userId, data: old({ name: "zona" }) } });
    await prisma.morningSymptom.create({ data: { userId, data: old({ name: "síntoma" }) } });
    await prisma.morningCheck.create({ data: { userId, date: day, data: old({ zones: {} }) } });
    await prisma.sessionPain.create({ data: { userId, sessionId: "sesion-sintetica", moment: "DURING", date: day, data: old({ zones: {} }) } });
    await prisma.stravaLink.create({ data: { userId, athleteId: `rot-${userId}`, tokenSealed: old({ access: "a" }) } });

    process.env.DATA_ENCRYPTION_KEY = KEY_B;
    process.env.DATA_ENCRYPTION_KEY_PREVIOUS = KEY_A;
    vi.resetModules();
    const { reencryptAll } = await import("./rotate");
    const r = await reencryptAll();
    for (const t of ["biometría (marcadores)", "biometría (valores)", "alergias", "notas de la profesional", "zonas del control", "síntomas del control", "control de la mañana", "dolor de sesión", "Strava (tokens)"]) {
      expect(r[t]?.rotated, t).toBeGreaterThanOrEqual(1);
    }

    delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
    vi.resetModules();
    const { openJson } = await import("./data-key");
    const where = { userId };
    const sealed = [
      ...(await prisma.biomarkerDef.findMany({ where })).map((x) => x.data),
      ...(await prisma.biomarkerEntry.findMany({ where })).map((x) => x.data),
      ...(await prisma.allergyProfile.findMany({ where })).map((x) => x.data),
      ...(await prisma.proClientNote.findMany({ where: { authorId: userId } })).map((x) => x.data),
      ...(await prisma.bodyZone.findMany({ where })).map((x) => x.data),
      ...(await prisma.morningSymptom.findMany({ where })).map((x) => x.data),
      ...(await prisma.morningCheck.findMany({ where })).map((x) => x.data),
      ...(await prisma.sessionPain.findMany({ where })).map((x) => x.data),
      ...(await prisma.stravaLink.findMany({ where })).map((x) => x.tokenSealed),
    ];
    expect(sealed).toHaveLength(9);
    for (const d of sealed) expect(() => openJson(d)).not.toThrow();
  });

  it("rotación v3.10.2: un justificante que solo está en la papelera (sin fila en Receipt) pasa a la clave nueva", async () => {
    const { mkdtemp, mkdir, readFile, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "rot-trash-"));
    process.env.UPLOAD_DIR = dir;
    try {
      const { sealBytes } = await import("./secret-box");
      const rel = "receipts/papelera-sintetico.pdf";
      await mkdir(join(dir, userId, "receipts"), { recursive: true });
      await writeFile(join(dir, userId, rel), sealBytes(Buffer.from("%PDF-sintetico"), KEY_A));
      await prisma.trashItem.create({ data: { userId, kind: "TRANSACTION", label: "sintético", data: {}, files: [rel] } });

      process.env.DATA_ENCRYPTION_KEY = KEY_B;
      process.env.DATA_ENCRYPTION_KEY_PREVIOUS = KEY_A;
      vi.resetModules();
      const { reencryptAll } = await import("./rotate");
      const r = await reencryptAll();
      expect(r["justificantes en la papelera"]?.rotated).toBeGreaterThanOrEqual(1);

      const { openBytes } = await import("./secret-box");
      const blob = await readFile(join(dir, userId, rel));
      expect(openBytes(blob, [KEY_B]).toString()).toBe("%PDF-sintetico");
      expect(() => openBytes(blob, [KEY_A])).toThrow();
    } finally {
      delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("la cadena de auditoría detecta un evento modificado en la BD", async () => {
    process.env.AUTH_SECRET = "secreto-de-prueba-auditoria";
    vi.resetModules();
    const audit = await import("./audit");
    await audit.recordEvent(userId, "LOGIN_SUCCESS", { ip: "10.0.0.1" });
    await audit.recordEvent(userId, "PASSWORD_CHANGED", { ip: "10.0.0.1" });
    await audit.recordEvent(userId, "DATA_EXPORTED", { ip: "10.0.0.1" }, "JSON");
    expect(await audit.auditIntegrity(userId)).toEqual({ ok: true, checked: 3 });
    const mid = await prisma.securityEvent.findFirstOrThrow({ where: { userId, type: "PASSWORD_CHANGED" } });
    await prisma.securityEvent.update({ where: { id: mid.id }, data: { ip: "6.6.6.6" } });
    expect(await audit.auditIntegrity(userId)).toMatchObject({ ok: false, brokenAt: mid.id });
  });
});
