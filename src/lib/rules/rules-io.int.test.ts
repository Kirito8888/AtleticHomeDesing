// v3.7 AT1b · exportar/importar reglas y aislamiento entre cuentas (BD real).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("reglas: exportar, importar y aislamiento", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let ar: typeof import("./athlete-rules-service");
  let a: string;
  let b: string;
  const stamp = Date.now();

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    ar = await import("./athlete-rules-service");
    a = (await prisma.user.create({ data: { email: `ruio-a-${stamp}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `ruio-b-${stamp}@test.dev` } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("ida y vuelta: exportar, borrar, importar = la misma regla", async () => {
    await ar.createRule(a, { key: "gap", kind: "throw-gap", enabled: false, params: { hours: 20 }, message: "Mensaje sintético" });
    await expect(ar.createRule(a, { key: "gap", kind: "throw-gap", enabled: false, params: { hours: 1 } })).rejects.toMatchObject({ status: 409 });
    const file = JSON.parse(JSON.stringify(await ar.exportRulesFile(a, { notice: "n", exportedAt: "2030-01-01T00:00:00Z" })));
    await ar.deleteRule(a, "gap");
    const prev = await ar.importRules(a, file, false);
    expect(prev.added).toHaveLength(1);
    expect(await ar.listRules(a)).toHaveLength(0); // la vista previa no escribe
    await ar.importRules(a, file, true);
    const [r] = await ar.listRules(a);
    expect([r.key, r.kind, r.enabled, r.params, r.message]).toEqual(["gap", "throw-gap", false, { hours: 20 }, "Mensaje sintético"]);
    const again = await ar.importRules(a, file, false);
    expect([again.added.length, again.changed.length, again.same]).toEqual([0, 0, 1]);
  });

  it("las inválidas no entran, otra versión se rechaza y nada se borra", async () => {
    const bad = { format: "atlenza-rules", version: 1, rules: [{ key: "x", kind: "throw-gap", enabled: true, params: { hours: 9999 } }, { key: "y", kind: "monotony", enabled: true, params: { max: 2 } }] };
    const r = await ar.importRules(a, bad, true);
    expect(r.invalid).toHaveLength(1);
    expect((await ar.listRules(a)).map((x) => x.key).sort()).toEqual(["gap", "y"]);
    await expect(ar.importRules(a, { ...bad, version: 2 }, true)).rejects.toMatchObject({ status: 400 });
  });

  it("otra cuenta: 404 al editar o borrar y la regla no cambia", async () => {
    await expect(ar.updateRule(b, "gap", { enabled: true })).rejects.toMatchObject({ status: 404 });
    await expect(ar.deleteRule(b, "gap")).rejects.toMatchObject({ status: 404 });
    expect((await ar.listRules(a)).find((x) => x.key === "gap")?.enabled).toBe(false);
    expect(await ar.listRules(b)).toHaveLength(0);
  });
});
