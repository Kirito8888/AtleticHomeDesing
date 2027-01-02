import { describe, expect, it } from "vitest";

import { diffSides, GAP, layoutSide, plateLook } from "./barbell";
import { EXAMPLE_SET, platesFor } from "./plates";

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

describe("dibujo de la barra", () => {
  it("más pesado, más grande; y el número se lee sobre su disco", () => {
    const sizes = [0.25, 0.5, 1.25, 2, 2.5, 5, 7.5, 10, 15, 20, 25, 50];
    const looks = sizes.map(plateLook);
    for (let i = 1; i < looks.length; i++) expect(looks[i].h).toBeGreaterThanOrEqual(looks[i - 1].h);
    for (const l of looks) {
      expect(contrast(l.fill, l.ink)).toBeGreaterThanOrEqual(4.5);
      expect(l.w).toBeGreaterThanOrEqual(14);
    }
    expect(new Set([25, 20, 15, 10, 5, 2.5, 1.25].map((k) => plateLook(k).fill)).size).toBe(7);
  });

  it("los discos no se pisan y el cierre va detrás del último", () => {
    const { plates, collarX, end } = layoutSide([25, 15, 2.5]);
    for (let i = 1; i < plates.length; i++) expect(plates[i].x).toBe(plates[i - 1].x + plates[i - 1].w + GAP);
    expect(collarX).toBe(plates[2].x + plates[2].w + GAP);
    expect(end).toBeGreaterThan(collarX);
    expect(layoutSide([]).plates).toEqual([]);
  });

  it("al cambiar el peso solo cambian los discos que cambian", () => {
    expect(diffSides([20, 20, 10], [20, 20, 10, 2.5])).toEqual({ added: ["2.5-0"], removed: [] });
    const d = diffSides([20, 20, 10], [20, 10]);
    expect([d.added, d.removed.map((p) => p.key)]).toEqual([[], ["20-1"]]);
  });

  it("el ejemplo: barra de 20 y discos estándar", () => {
    expect(platesFor(105, EXAMPLE_SET).exact?.side).toEqual([25, 15, 2.5]);
    expect(platesFor(20, EXAMPLE_SET).exact?.side).toEqual([]);
    const odd = platesFor(103.7, EXAMPLE_SET);
    expect([odd.exact, odd.below?.kg, odd.above?.kg]).toEqual([null, 102.5, 105]);
  });
});
