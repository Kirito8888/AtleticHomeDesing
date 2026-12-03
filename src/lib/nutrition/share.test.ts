// v3.6 NC12 · Compartir por copia (puro): saneado de la foto, nombres libres, token y caducidad.
import { describe, expect, it } from "vitest";

import { foodPayload, freeName, hashShareToken, isShareToken, linkExpiry, newShareToken, recipeFoodIds, recipePayload, shareSummary } from "./share";

describe("foto saneada", () => {
  it("un alimento propio sale sin código de barras, dueña ni claves fuera del catálogo", () => {
    const p = foodPayload({ name: "Bizcocho", brand: "", kcalPer100g: 380, proteinPer100g: 6, carbsPer100g: 50, fatPer100g: 17, nutrients: { iron: 1.2, hack: 9, sugars: 30 } });
    expect(p).toEqual({ name: "Bizcocho", brand: null, kcalPer100g: 380, proteinPer100g: 6, carbsPer100g: 50, fatPer100g: 17, nutrients: { iron: 1.2, sugars: 30 } });
    expect(JSON.stringify(p)).not.toMatch(/barcode|owner|hack/);
  });
  it("en una receta solo se conserva el foodId del catálogo común", () => {
    const items = [
      { foodId: "comun", name: "Arroz", grams: 100, kcal100: 350, protein100: 7, carbs100: 77, fat100: 1 },
      { foodId: "propio", name: "Salsa", grams: 20, kcal100: 200, protein100: 1, carbs100: 10, fat100: 17 },
      { name: "Sal", grams: 1, kcal100: 0, protein100: 0, carbs100: 0, fat100: 0 },
    ];
    expect(recipeFoodIds(items).sort()).toEqual(["comun", "propio"]);
    const p = recipePayload({ name: "Arroz", servings: 2, items }, new Set(["comun"]))!;
    expect(p.items.map((i) => ("foodId" in i ? i.foodId : null))).toEqual(["comun", null, null]);
    expect(recipePayload({ name: "", servings: 2, items }, new Set())).toBeNull();
  });
  it("resumen sin ids", () => {
    expect(shareSummary("RECIPE", { name: "R", servings: 1, items: [{ name: "a", grams: 1, kcal100: 1, protein100: 1, carbs100: 1, fat100: 1 }] })).toBe("1 ración · 1 ingrediente");
    expect(shareSummary("FOOD", { nope: 1 })).toBe("");
  });
});

describe("nombres y enlaces", () => {
  it("nombre libre para la copia de una receta", () => {
    expect(freeName("Tarta", new Set())).toBe("Tarta");
    expect(freeName("Tarta", new Set(["Tarta", "Tarta (2)"]))).toBe("Tarta (3)");
    expect(freeName("x".repeat(80), new Set(["x".repeat(80)])).length).toBeLessThanOrEqual(80);
  });
  it("token de 32 bytes en base64url; en BD solo su hash", () => {
    const { token, hash } = newShareToken();
    expect(isShareToken(token)).toBe(true);
    expect(hash).toBe(hashShareToken(token));
    expect(hash).not.toContain(token);
    expect(isShareToken("corto")).toBe(false);
    expect(isShareToken(`${token}/../x`)).toBe(false);
  });
  it("caducidad acotada a 1–168 h (48 por defecto)", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const h = (d: Date) => (d.getTime() - now.getTime()) / 3_600_000;
    expect(h(linkExpiry(now, undefined))).toBe(48);
    expect(h(linkExpiry(now, 0))).toBe(1);
    expect(h(linkExpiry(now, 9999))).toBe(168);
  });
});
