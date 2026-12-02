import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { prisma } from "@/lib/prisma";

import { chartRange, chartsData } from "./charts-service";

const key = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/security/data-key", async (orig) => ({ ...(await orig<typeof import("@/lib/security/data-key")>()), dataKeyConfigured: () => key.on }));

const mk = (tag: string) => prisma.user.create({ data: { email: `${tag}-${Date.now()}@charts.test`, name: tag }, select: { id: true } });
let a: string;
let b: string;

beforeAll(async () => {
  a = (await mk("ga")).id;
  b = (await mk("gb")).id;
  const day = new Date("2026-11-02T00:00:00Z");
  await prisma.recoveryMetrics.create({ data: { userId: a, date: day, bodyWeightKg: 70, bodyFatPct: 20, bodyCompSource: "APPLE_BIA" } });
  await prisma.recoveryMetrics.create({ data: { userId: b, date: day, bodyWeightKg: 99 } });
  await prisma.macros.create({ data: { userId: a, date: day, mealType: "LUNCH", quantityG: 100, kcal: 500, proteinG: 30, carbsG: 50, fatG: 10, ironMg: 2 } });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
});

describe("chartsData", () => {
  it("solo devuelve lo de la dueña y deja las tomas con sus nutrientes", async () => {
    const mine = await chartsData(a, "2026-11-01", "2026-11-07");
    expect(mine.metrics.map((m) => m.bodyWeightKg)).toEqual([70]);
    expect(mine.meals).toHaveLength(1);
    expect(mine.meals[0].nutrients.iron).toBe(2);
    const other = await chartsData(b, "2026-11-01", "2026-11-07");
    expect(other.metrics.map((m) => m.bodyWeightKg)).toEqual([99]);
    expect(other.meals).toHaveLength(0);
  });
  it("sin clave de cifrado el ISAK no se lee (null)", async () => {
    key.on = false;
    try {
      expect((await chartsData(a, "2026-11-01", "2026-11-07")).isak).toBeNull();
    } finally {
      key.on = true;
    }
  });
});

describe("chartRange", () => {
  it("preset, invertido, futuro y tope de 366 días", () => {
    expect(chartRange(undefined, undefined, "2026-11-30", 7)).toEqual({ from: "2026-11-24", to: "2026-11-30", custom: false });
    expect(chartRange("2026-11-10", "2026-11-01", "2026-11-30", 7)).toMatchObject({ from: "2026-11-01", to: "2026-11-10", custom: true });
    expect(chartRange(undefined, "2027-01-01", "2026-11-30", 7).to).toBe("2026-11-30");
    const r = chartRange("2020-01-01", "2026-11-30", "2026-11-30", 7);
    expect(r.from).toBe("2025-11-30");
  });
});
