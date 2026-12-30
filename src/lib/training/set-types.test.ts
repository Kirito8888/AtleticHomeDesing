import { describe, expect, it } from "vitest";

import { afterSet, clusterText, countsAsSet, estimatesRm, groupsOf, normalizeSets, removeBlock, type TypedSet } from "./set-types";

const s = (exerciseId: string, o: Partial<TypedSet> = {}): TypedSet => ({ exerciseId, reps: 5, isWarmup: false, ...o });

describe("tipos de serie", () => {
  it("la descendente suma kilos pero no es otra serie; ni ella ni el cluster estiman la 1RM", () => {
    expect(countsAsSet(s("a"))).toBe(true);
    expect(countsAsSet(s("a", { setType: "DROP" }))).toBe(false);
    expect(countsAsSet(s("a", { isWarmup: true }))).toBe(false);
    expect(countsAsSet(s("a", { reps: 0 }))).toBe(false);
    expect([null, "AMRAP", "DROP", "CLUSTER"].map((t) => estimatesRm({ setType: t as never }))).toEqual([true, true, false, false]);
  });

  it("una descendente sin serie efectiva del mismo ejercicio antes pasa a normal; el calentamiento no tiene tipo", () => {
    const out = normalizeSets([s("a", { setType: "DROP" }), s("a", { setType: "DROP" }), s("b", { setType: "DROP" }), s("b", { isWarmup: true, setType: "AMRAP" }), s("b", { setType: "DROP" })]);
    expect(out.map((x) => x.setType)).toEqual([null, "DROP", null, null, null]);
  });

  it("los datos de cluster solo quedan en un cluster y con un bloque menor que el total", () => {
    const [a, b, c] = normalizeSets([s("a", { setType: "CLUSTER", reps: 6, clusterReps: 2, clusterRestSec: 15 }), s("a", { clusterReps: 2, clusterRestSec: 15 }), s("a", { setType: "CLUSTER", reps: 3, clusterReps: 3 })]);
    expect([a.clusterReps, a.clusterRestSec]).toEqual([2, 15]);
    expect([b.clusterReps, b.clusterRestSec]).toEqual([null, null]);
    expect([c.setType, c.clusterReps]).toEqual(["CLUSTER", null]);
  });

  it("superseries: hace falta más de un ejercicio, seguidos, y se renumeran", () => {
    const out = normalizeSets([s("a", { groupKey: 7 }), s("a", { groupKey: 7 }), s("b", { groupKey: 3 }), s("c", { groupKey: 3 }), s("d"), s("e", { groupKey: 3 }), s("f", { groupKey: 3 })]);
    expect(out.map((x) => x.groupKey)).toEqual([null, null, 1, 1, null, 2, 2]);
  });

  it("texto del cluster", () => {
    expect([clusterText(6, 2), clusterText(8, 3), clusterText(5, null), clusterText(5, 5)]).toEqual(["6 (2+2+2)", "8 (3+3+2)", "5", "5"]);
  });
});

describe("superseries en el formulario", () => {
  const b = (n: number, linked = false) => ({ linked, sets: Array.from({ length: n }, () => ({ isWarmup: false, done: false })) });

  it("agrupa por «unido al anterior»; el primero no puede ir unido a nada", () => {
    expect(groupsOf([b(1, true), b(1), b(1, true), b(1, true), b(1)]).map((g) => (g ? `${g.group}.${g.pos}/${g.size}` : "-"))).toEqual(["-", "1.0/3", "1.1/3", "1.2/3", "-"]);
  });

  it("al quitar el primero de una superserie, el resto no se une al ejercicio de antes", () => {
    const x = [{ id: "a" }, { id: "b" }, { id: "c", linked: true }, { id: "d", linked: true }];
    expect(removeBlock(x, 1).map((k) => [k.id, !!k.linked])).toEqual([["a", false], ["c", false], ["d", true]]);
    expect(removeBlock(x, 2).map((k) => [k.id, !!k.linked])).toEqual([["a", false], ["b", false], ["d", true]]);
  });

  it("en una superserie se descansa al cerrar la ronda, no entre ejercicios", () => {
    const blocks = [b(2), b(2, true)];
    expect(afterSet(blocks, 0, 0)).toEqual({ rest: false, next: { block: 1, set: 0 } });
    expect(afterSet(blocks, 1, 0)).toEqual({ rest: true, next: null });
    expect(afterSet(blocks, 0, 1)).toEqual({ rest: false, next: { block: 1, set: 1 } });
    blocks[1].sets[0].done = true;
    expect(afterSet(blocks, 0, 0).rest).toBe(true);
    expect(afterSet([b(1), b(1)], 0, 0)).toEqual({ rest: true, next: null });
  });

  it("la ronda no cuenta calentamientos ni descendentes, y antes de una descendente no se descansa", () => {
    const blocks = [
      { sets: [{ isWarmup: true }, { setType: null }, { setType: "DROP" as const }, { setType: null }] },
      { linked: true, sets: [{ setType: null }, { setType: null }] },
    ];
    expect(afterSet(blocks, 0, 0)).toEqual({ rest: true, next: null });
    expect(afterSet(blocks, 0, 1)).toEqual({ rest: false, next: { block: 0, set: 2 } });
    expect(afterSet(blocks, 0, 2)).toEqual({ rest: false, next: { block: 1, set: 0 } });
    expect(afterSet(blocks, 0, 3)).toEqual({ rest: false, next: { block: 1, set: 1 } });
  });
});
