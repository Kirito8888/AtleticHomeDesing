import { describe, expect, it } from "vitest";

import { type PlateSet, platesFor, sideLoads, sideText } from "./plates";
import { warmupRows } from "./warmup-sets";

const gym: PlateSet = { barKg: 20, plates: [{ kg: 20, pairs: 2 }, { kg: 10, pairs: 1 }, { kg: 5, pairs: 1 }, { kg: 2.5, pairs: 1 }, { kg: 1.25, pairs: 1 }] };

describe("discos por lado", () => {
  it("peso exacto con los discos propios, del más pesado al más ligero", () => {
    expect(platesFor(102.5, gym).exact).toEqual({ kg: 102.5, side: [20, 20, 1.25] });
    expect(platesFor(20, gym).exact).toEqual({ kg: 20, side: [] });
  });

  it("si no sale, el más cercano por debajo y por encima", () => {
    const a = platesFor(83, gym);
    expect(a.exact).toBeNull();
    expect([a.below?.kg, a.above?.kg]).toEqual([82.5, 85]);
  });

  it("respeta las parejas que hay: con una sola de 20 no pone dos", () => {
    const poco: PlateSet = { barKg: 20, plates: [{ kg: 20, pairs: 1 }, { kg: 5, pairs: 2 }] };
    expect(platesFor(80, poco)).toMatchObject({ exact: { kg: 80, side: [20, 5, 5] } });
    expect(platesFor(100, poco)).toMatchObject({ exact: null, below: { kg: 80 }, above: null, maxKg: 80 });
  });

  it("menos que la barra: no hay nada por debajo y lo mínimo es la barra", () => {
    expect(platesFor(15, gym)).toMatchObject({ exact: null, below: null, above: { kg: 20, side: [] } });
  });

  it("no es voraz: 30 por lado con 25, 15 y 15 son dos discos de 15", () => {
    expect(platesFor(80, { barKg: 20, plates: [{ kg: 25, pairs: 1 }, { kg: 15, pairs: 2 }] }).exact?.side).toEqual([15, 15]);
  });

  it("usa los menos discos posibles", () => {
    expect(sideLoads([{ kg: 5, pairs: 4 }, { kg: 10, pairs: 2 }, { kg: 20, pairs: 1 }]).get(80)).toEqual([20]);
  });

  it("texto del lado", () => {
    expect([sideText([20, 20, 1.25], (n) => String(n).replace(".", ",")), sideText([])]).toEqual(["2×20 + 1,25", "solo la barra"]);
  });
});

describe("calentamiento por % de la carga", () => {
  const steps = [{ pct: 80, reps: 2 }, { pct: 40, reps: 5 }, { pct: 60, reps: 3 }];

  it("de menos a más, al escalón de kg", () => {
    expect(warmupRows(100, steps, { step: 2.5 })).toEqual([{ pct: 40, reps: 5, kg: 40 }, { pct: 60, reps: 3, kg: 60 }, { pct: 80, reps: 2, kg: 80 }]);
    expect(warmupRows(83, [{ pct: 60, reps: 3 }], { step: 2.5, round: "down" })[0].kg).toBe(47.5);
  });

  it("con discos propios solo salen pesos que se pueden cargar, sin repetir y como mínimo la barra", () => {
    const pocos: PlateSet = { barKg: 20, plates: [{ kg: 10, pairs: 2 }] };
    expect(warmupRows(60, steps, { step: 2.5, plates: pocos }).map((r) => r.kg)).toEqual([20, 40]);
    expect(warmupRows(30, steps, { step: 2.5, plates: pocos }).map((r) => r.kg)).toEqual([20]);
  });

  it("sin peso de trabajo no hay calentamiento, y nunca iguala al de trabajo", () => {
    expect(warmupRows(0, steps, { step: 2.5 })).toEqual([]);
    expect(warmupRows(2.5, steps, { step: 2.5 })).toEqual([]);
  });
});
