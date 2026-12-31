import { describe, expect, it } from "vitest";

import { discountPantry, gramsOfQty, pantryKey, shoppingSummary } from "@/lib/nutrition/pantry";

describe("despensa", () => {
  it("cruza sin mayúsculas, acentos ni espacios de más", () => {
    expect(pantryKey("  Plátano   Maduro ")).toBe("platano maduro");
  });
  it("solo lee gramos cuando la cantidad es un peso", () => {
    expect(gramsOfQty("250 g")).toBe(250);
    expect(gramsOfQty("1,5 kg")).toBe(1500);
    expect(gramsOfQty("2 bricks")).toBeNull();
    expect(gramsOfQty(null)).toBeNull();
  });
  it("resta lo que hay, y sin cantidad apuntada no quita nada", () => {
    const needs = [
      { name: "Arroz", qty: "300 g" },
      { name: "Pollo", qty: "200 g" },
      { name: "Aceite", qty: "20 g" },
      { name: "Sal", qty: null },
    ];
    const r = discountPantry(needs, [
      { name: "arroz", grams: 100 },
      { name: "POLLO", grams: 500 },
      { name: "aceite", grams: null },
      { name: "sal", grams: 1000 },
    ]);
    expect(r.toBuy).toEqual([{ name: "Arroz", qty: "200 g" }, { name: "Aceite", qty: "20 g" }, { name: "Sal", qty: null }]);
    expect(r.covered).toEqual(["Pollo"]);
    expect(r.reduced).toBe(1);
    expect(shoppingSummary({ added: 3, covered: r.covered, reduced: 1 })).toContain("ya en casa: Pollo");
  });
});
