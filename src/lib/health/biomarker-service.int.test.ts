// NC9 · Biometría propia con BD real: cifrada, solo para su dueña, un valor por marcador y día.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const HAS_DB = Boolean(process.env.DATABASE_URL) && Boolean(process.env.TOTP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY);

describe.skipIf(!HAS_DB)("biometría propia (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./biomarker-service");
  let a: string;
  let b: string;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./biomarker-service");
    const t = Date.now();
    a = (await prisma.user.create({ data: { email: `bio-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `bio-b-${t}@test.dev` } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("guarda cifrado: ni nombre, unidad ni valor en claro; con consentimiento HEALTH", async () => {
    const { id } = await svc.createBiomarker(a, { name: "Glucosa rara", unit: "mg/dl", kind: "number" });
    await svc.setBiomarkerEntry(a, id, day, 93.5);
    const def = await prisma.biomarkerDef.findFirstOrThrow({ where: { id } });
    const ent = await prisma.biomarkerEntry.findFirstOrThrow({ where: { defId: id } });
    for (const raw of [def.data, ent.data]) {
      expect(raw.startsWith("v1:")).toBe(true);
      expect(raw).not.toMatch(/Glucosa|mg\/dl|value|name/);
    }
    expect(await prisma.consent.count({ where: { userId: a, purpose: "HEALTH" } })).toBe(0); // v3.15: el servicio nunca lo anota solo
    const [m] = await svc.listBiomarkers(a);
    expect(m).toMatchObject({ name: "Glucosa rara", unit: "mg/dl", kind: "number" });
    expect(m.points).toEqual([{ date: day, value: 93.5 }]);
  });

  it("un valor por marcador y día (sustituye) y valida el tipo", async () => {
    const { id } = await svc.createBiomarker(a, { name: "Dolor", kind: "scale" });
    await svc.setBiomarkerEntry(a, id, day, 3);
    await svc.setBiomarkerEntry(a, id, day, 8);
    expect(await prisma.biomarkerEntry.count({ where: { defId: id } })).toBe(1);
    await expect(svc.setBiomarkerEntry(a, id, day, 11)).rejects.toMatchObject({ status: 400 });
    await expect(svc.setBiomarkerEntry(a, id, "2999-01-01", 1)).rejects.toMatchObject({ status: 400 });
    expect((await svc.listBiomarkers(a)).find((x) => x.id === id)!.points[0].value).toBe(8);
    await svc.deleteBiomarkerEntry(a, id, day);
    expect((await svc.listBiomarkers(a)).find((x) => x.id === id)!.points).toEqual([]);
  });

  it("otra cuenta: no lista, no escribe, no borra (404)", async () => {
    const { id } = await svc.createBiomarker(a, { name: "Sueño percibido", kind: "bool" });
    expect(await svc.listBiomarkers(b)).toEqual([]);
    await expect(svc.setBiomarkerEntry(b, id, day, true)).rejects.toMatchObject({ status: 404 });
    await expect(svc.updateBiomarker(b, id, { name: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteBiomarker(b, id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteBiomarkerEntry(b, id, day)).rejects.toMatchObject({ status: 404 });
    await svc.deleteBiomarker(a, id);
    expect(await prisma.biomarkerEntry.count({ where: { defId: id } })).toBe(0);
  });

  it("el tipo no cambia y hay tope de marcadores", async () => {
    const { id } = await svc.createBiomarker(b, { name: "Uno", kind: "number", unit: "u" });
    await expect(svc.updateBiomarker(b, id, { kind: "bool" })).rejects.toBeTruthy();
    await svc.updateBiomarker(b, id, { archived: true, name: "Uno bis" });
    expect((await svc.listBiomarkers(b))[0]).toMatchObject({ name: "Uno bis", archived: true, kind: "number" });
    for (let i = 1; i < 30; i++) await svc.createBiomarker(b, { name: `m${i}`, kind: "bool" });
    await expect(svc.createBiomarker(b, { name: "de más", kind: "bool" })).rejects.toMatchObject({ status: 409 });
  });
});
