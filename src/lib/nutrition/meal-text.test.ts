import { describe, expect, it } from "vitest";

import { parseMealText } from "@/lib/nutrition/meal-text";

describe("comida escrita sin IA", () => {
  it("separa alimentos y solo apunta los gramos dichos", () => {
    expect(parseMealText("He comido 200 g de arroz blanco, pechuga de pollo 150 gramos y una manzana")).toEqual([
      { name: "arroz blanco", grams: 200 },
      { name: "pechuga de pollo", grams: 150 },
      { name: "manzana", grams: null },
    ]);
  });
  it("la coma decimal no separa y los kilos pasan a gramos", () => {
    expect(parseMealText("0,3 kg de patata con 10 ml de aceite")).toEqual([
      { name: "patata", grams: 300 },
      { name: "aceite", grams: 10 },
    ]);
  });
  it("sin alimentos no inventa nada", () => {
    expect(parseMealText(" , y ")).toEqual([]);
  });
});
