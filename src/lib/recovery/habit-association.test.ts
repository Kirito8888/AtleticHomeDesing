import { describe, expect, it } from "vitest";

import { associate, type DayMetrics } from "./habit-association";

const day = (i: number) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
const TODAY = day(30);

/** El hábito se hace los días pares; la mañana siguiente lleva el valor dado. */
function build(yes: number, no: number, every = 2) {
  const done = new Set<string>();
  const metrics = new Map<string, DayMetrics>();
  for (let i = 0; i < 30; i++) {
    const did = i % every === 0;
    if (did) done.add(day(i));
    metrics.set(day(i + 1), { sleepHours: (did ? yes : no) + (i % 3) * 0.1 });
  }
  return { done, metrics };
}
const sleep = (r: ReturnType<typeof associate>) => r.find((m) => m.key === "sleepHours")!;

describe("v3.22 · asociación entre hábitos y recuperación", () => {
  it("usa la mañana siguiente y marca una diferencia clara", () => {
    const { done, metrics } = build(8, 6.5);
    const m = sleep(associate(day(0), done, metrics, TODAY, 7));
    expect(m).toMatchObject({ withN: 15, withoutN: 15, verdict: "higher" });
    expect(m.withMean! - m.withoutMean!).toBeCloseTo(1.5, 0);
  });

  it("por debajo del mínimo en un grupo no da medias", () => {
    const { done, metrics } = build(8, 6.5, 6);
    expect(sleep(associate(day(0), done, metrics, TODAY, 7))).toMatchObject({ withN: 5, verdict: "insufficient", withMean: null });
  });

  it("sin diferencia, lo dice; sin registro no es 0 y la métrica vacía no tiene datos", () => {
    const { done, metrics } = build(7, 7);
    const r = associate(day(0), done, metrics, TODAY, 7);
    expect(sleep(r).verdict).toBe("none");
    expect(r.find((m) => m.key === "restingHr")).toMatchObject({ withN: 0, withoutN: 0, verdict: "insufficient" });
  });

  it("no cuenta los días anteriores a que existiera el hábito", () => {
    const { done, metrics } = build(8, 6);
    const m = sleep(associate(day(20), done, metrics, TODAY, 5));
    expect(m.withN + m.withoutN).toBe(10);
  });
});
