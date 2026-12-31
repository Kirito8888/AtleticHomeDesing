import { describe, expect, it } from "vitest";

import { fromSm2, intervalFor, intervalText, nextMemory, ratingOf, retrievability, schedule, type Rating } from "./fsrs";

// Valores de referencia sacados de ts-fsrs 5.4.2 (FSRS-6, parámetros por defecto), que no es dependencia de la app.
const REF: Array<[days: number, r: Rating, stability: number, difficulty: number]> = [
  [0, 1, 5.8304203, 8.34176237], [0, 2, 20, 6.66599536], [0, 3, 20, 4.99022837], [0, 4, 29.68343333, 3.31446137],
  [10, 1, 1.81853777, 8.34176237], [10, 2, 33.85468109, 6.66599536], [10, 3, 43.03738125, 4.99022837], [10, 4, 63.14671135, 3.31446137],
  [20, 1, 1.94358119, 8.34176237], [20, 2, 43.60433884, 6.66599536], [20, 3, 59.24898377, 4.99022837], [20, 4, 93.5094217, 3.31446137],
  [60, 1, 2.25666451, 8.34176237], [60, 2, 66.67731816, 6.66599536], [60, 3, 97.61442992, 4.99022837], [60, 4, 165.3640658, 3.31446137],
];

describe("FSRS-6 frente a la implementación de referencia", () => {
  it("primer repaso", () => {
    const ref = [[0.212, 6.4133], [1.2931, 5.11217071], [2.3065, 2.11810397], [8.2956, 1]];
    ref.forEach(([s, d], i) => {
      const m = nextMemory(null, 0, (i + 1) as Rating);
      expect(m.stability).toBeCloseTo(s, 5);
      expect(m.difficulty).toBeCloseTo(d, 5);
    });
  });
  it.each(REF)("tras %i días con nota %i", (days, r, s, d) => {
    const m = nextMemory({ stability: 20, difficulty: 5 }, days, r);
    expect(m.stability).toBeCloseTo(s, 4);
    expect(m.difficulty).toBeCloseTo(d, 5);
  });
  it("el fallo no sube la estabilidad por encima de su tope", () => {
    expect(nextMemory({ stability: 3, difficulty: 8 }, 7, 1).stability).toBeCloseTo(0.75691296, 4);
  });
  it("intervalos por objetivo de recuerdo", () => {
    expect([1, 5, 20, 100].map((s) => intervalFor(s, 0.8))).toEqual([3, 17, 66, 332]);
    expect([1, 5, 20, 100].map((s) => intervalFor(s, 0.9))).toEqual([1, 5, 20, 100]);
    expect([1, 5, 20, 100].map((s) => intervalFor(s, 0.95))).toEqual([1, 2, 8, 40]);
    expect(retrievability(20, 20)).toBeCloseTo(0.9, 6);
  });
});

describe("paso desde SM-2", () => {
  it("el intervalo pasa a estabilidad y la facilidad ordena la dificultad", () => {
    const easy = fromSm2({ easeFactor: 2.8, intervalDays: 15 });
    const hard = fromSm2({ easeFactor: 1.3, intervalDays: 15 });
    expect(easy.stability).toBe(15);
    expect(hard.difficulty).toBeGreaterThan(easy.difficulty);
    for (const m of [easy, hard]) expect(m.difficulty).toBeGreaterThanOrEqual(1);
  });
  it("acertar a tiempo nunca acorta el intervalo que ya tenía", () => {
    for (const intervalDays of [1, 6, 15, 40, 200]) {
      for (const easeFactor of [1.3, 2, 2.5, 3]) {
        const s = schedule(fromSm2({ easeFactor, intervalDays }), intervalDays, 0.9);
        expect(s[3].intervalDays, `${intervalDays} d, ${easeFactor}`).toBeGreaterThan(intervalDays);
      }
    }
  });
});

describe("botones", () => {
  it("«Otra vez» vuelve mañana y los demás van en orden", () => {
    for (const prev of [null, { stability: 0.2, difficulty: 10 }, { stability: 1, difficulty: 5 }, { stability: 300, difficulty: 2 }]) {
      for (const days of [0, 1, 30, 400]) {
        const s = schedule(prev, days, 0.9);
        expect(s[1].intervalDays).toBe(1);
        expect(s[2].intervalDays).toBeGreaterThanOrEqual(1);
        expect(s[3].intervalDays).toBeGreaterThan(s[2].intervalDays);
        expect(s[4].intervalDays).toBeGreaterThan(s[3].intervalDays);
      }
    }
  });
  it("notas de la app y texto del intervalo", () => {
    expect([0, 1, 2, 3, 4, 5].map(ratingOf)).toEqual([1, 1, 1, 2, 3, 4]);
    expect([1, 13, 21, 90, 365, 550].map(intervalText)).toEqual(["1 d", "13 d", "3 sem", "3 meses", "1 año", "1,5 años"]);
  });
});
