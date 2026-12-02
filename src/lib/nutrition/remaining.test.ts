import { describe, expect, it } from "vitest";

import { remainingToday } from "./remaining";

const goal = { kcal: 2400, proteinG: 130, carbsG: 300, fatG: 70 };

describe("lo que te queda hoy (NE3)", () => {
  it("sin excesos: objetivo − comido, nunca negativo", () => {
    const r = remainingToday({ goal, eaten: { kcal: 1000, proteinG: 150, carbsG: 100, fatG: 20 }, carbsFloorG: 200 });
    expect(r).toMatchObject({ kcal: 1400, proteinG: 0, carbsG: 200, fatG: 50, carbsTrimmedG: 0, warnings: [] });
  });
  it("grasa de más: 10 g de grasa = 22,5 g de hidratos menos", () => {
    const r = remainingToday({ goal, eaten: { kcal: 1500, proteinG: 80, carbsG: 100, fatG: 80 }, carbsFloorG: 150 });
    expect(r.carbsTrimmedG).toBe(23); // 22,5 redondeado
    expect(r.carbsG).toBe(178); // 277,5 − 100
    expect(r.fatG).toBe(0);
    expect(r.warnings).toEqual([]);
  });
  it("no baja de los hidratos mínimos del día: avisa y no recorta", () => {
    const r = remainingToday({ goal: { ...goal, carbsG: 160 }, eaten: { kcal: 1500, proteinG: 80, carbsG: 50, fatG: 100 }, carbsFloorG: 150 });
    expect(r.carbsTrimmedG).toBe(10); // solo hasta el mínimo (160 − 150)
    expect(r.carbsG).toBe(100); // 150 − 50
    expect(r.warnings.join(" ")).toMatch(/No cabe/);
  });
  it("grasa por encima del 35 % de las kcal: sin margen y avisa", () => {
    const r = remainingToday({ goal: { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 90 }, eaten: { kcal: 1200, proteinG: 50, carbsG: 50, fatG: 80 }, carbsFloorG: 100 });
    expect(r.fatG).toBe(0);
    expect(r.warnings.join(" ")).toMatch(/35 %/);
  });
  it("la grasa restante nunca lleva a pasar del 35 %", () => {
    const r = remainingToday({ goal: { kcal: 2000, proteinG: 100, carbsG: 200, fatG: 100 }, eaten: { kcal: 600, proteinG: 30, carbsG: 50, fatG: 60 }, carbsFloorG: 100 });
    expect(r.fatG).toBe(18); // tope 35 % = 77,8 g → 77,8 − 60
  });
  it("sin peso (sin mínimo): avisa", () => {
    const r = remainingToday({ goal, eaten: { kcal: 1500, proteinG: 80, carbsG: 100, fatG: 80 }, carbsFloorG: null });
    expect(r.warnings.join(" ")).toMatch(/Sin tu peso/);
  });
});
