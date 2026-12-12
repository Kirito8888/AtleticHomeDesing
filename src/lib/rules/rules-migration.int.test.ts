// v3.7 AT1a · Puerta 0.2: la migración de datos convierte en reglas activas SOLO los umbrales cambiados a mano
// (distintos del valor por defecto anterior). Se ejecuta el SQL real de prisma/data-migrations dentro de una
// transacción que se revierte al final (no toca las demás cuentas de la BD de desarrollo). Datos sintéticos.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStamp } from "@/test/stamp";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const SQL = readFileSync(join(process.cwd(), "prisma/data-migrations/20280201080000_v3_7_features.sql"), "utf8");

/** Ejecuta el SQL de la migración (fichero estático del repo, sin datos de entrada) en una transacción que se revierte. */
async function inRollback<T>(fn: (q: (sql: string, args?: unknown[]) => Promise<Array<Record<string, unknown>>>) => Promise<T>): Promise<T> {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL!.replace(/\?.*/, "") });
  await client.connect();
  try {
    await client.query("BEGIN");
    return await fn(async (sql, args) => (await client.query(sql, args as unknown[])).rows);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}

/** Prefs tal como las guardaba v3.6 al pulsar «Guardar» sin cambiar nada (todos los valores por defecto). */
const OLD_DEFAULTS = { squeezeMax: 3, heelMax: 3, feelingPainMax: 4, weightGainWeekKg: 0.5, weightBlockKg: 1, weightMinKg: null, bodyFatBlockPts: 3, throwCapRatio: 1.3, throwMinHours: 48, sprintVolumeRatio: 1.3, kmRampPct: 10, kmRampMinKm: 5, jumpCapRatio: 1.3, hrvDropPct: 3, videoMinPct: 50, monotonyMax: 2, sleepTargetH: 8, sleepDebtMaxH: 5, kgStep: 2.5 };

describe.skipIf(!HAS_DB)("migración de datos v3.7: umbrales → reglas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const t = testStamp();
  const TODAY = "2026-11-11";
  let changed: string;
  let defaults: string;
  let none: string;
  let invalid: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    const mk = async (tag: string, prefs?: object) => {
      const id = (await prisma.user.create({ data: { email: `rm-${tag}-${t}@test.dev` } })).id;
      if (prefs !== undefined) await prisma.athleteProfile.create({ data: { userId: id, prefs } });
      await prisma.recoveryMetrics.create({ data: { userId: id, date: new Date("2026-11-10"), squeezePain: 3, heelPain: 9 } });
      return id;
    };
    // Cambió el squeeze (2), las horas entre lanzamientos (30), el sueño objetivo (7) y el peso mínimo; el resto igual
    changed = await mk("changed", { ...OLD_DEFAULTS, squeezeMax: 2, throwMinHours: 30, sleepTargetH: 7, weightMinKg: 61.5 });
    defaults = await mk("defaults", OLD_DEFAULTS);
    none = await mk("none");
    invalid = await mk("invalid", { squeezeMax: 42, heelMax: "5", throwCapRatio: 9 });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("solo lo cambiado pasa a regla activa, es idempotente y conserva el aviso", async () => {
    const { parseRule } = await import("./catalog");
    const { evaluateRules } = await import("./engine");
    const { loadRuleInputs } = await import("./rules-service");
    const inputs = await loadRuleInputs(changed, TODAY);
    await inRollback(async (q) => {
      await q(SQL);
      await q(SQL); // segunda vez: sin duplicados ni errores
      const rows = (await q(`select "userId", key, kind, enabled, params from "AthleteRule" where "userId" = any($1) order by key`, [[changed, defaults, none, invalid]])) as Array<{ userId: string; key: string; kind: string; enabled: boolean; params: unknown }>;
      const mine = rows.filter((r) => r.userId === changed);
      expect(mine.map((r) => [r.key, r.kind, r.enabled, r.params])).toEqual([
        ["pain-squeezePain", "pain-check", true, { field: "squeezePain", max: 2, repeat: true }],
        ["sleep-debt", "sleep-debt", true, { targetH: 7, maxH: 5 }],
        ["throw-gap", "throw-gap", true, { hours: 30 }],
        ["weight-min", "weight-min", true, { kg: 61.5 }],
      ]);
      expect(rows.filter((r) => r.userId !== changed)).toEqual([]); // valores por defecto, sin prefs o fuera de rango: nada
      // La cuenta con el umbral cambiado conserva su aviso (squeeze 3 > 2); el talón 9 ya no avisa (umbral por defecto)
      const rules = mine.map(parseRule).filter((r) => r !== null);
      expect(rules).toHaveLength(4);
      expect(evaluateRules({ today: TODAY, rules, ...inputs }).map((a) => a.id)).toEqual(["pain-squeezePain"]);
    });
    expect(await prisma.athleteRule.count({ where: { userId: changed } })).toBe(0); // revertido
  });

  it("no pisa una regla que ya existiera con la misma clave", async () => {
    await prisma.athleteRule.create({ data: { userId: changed, key: "throw-gap", kind: "throw-gap", enabled: false, params: { hours: 72 } } });
    await inRollback(async (q) => {
      await q(SQL);
      const [r] = await q(`select enabled, params from "AthleteRule" where "userId" = $1 and key = 'throw-gap'`, [changed]);
      expect([r.enabled, r.params]).toEqual([false, { hours: 72 }]);
    });
  });
});
