import { describe, expect, it } from "vitest";

import { allergenCheck, allergensFromOff, combineChecks, ownFoodAllergens, readFoodAllergens, warningText } from "./allergens";

describe("NC14 · alérgenos (puro)", () => {
  it("OFF: filtra a los 14 de la UE y distingue «sin alérgenos» de «sin datos»", () => {
    expect(allergensFromOff({ allergens_tags: ["en:milk", "en:invented"], traces_tags: ["en:nuts", "en:milk"], ingredients_n: 4 })).toEqual({ tags: ["en:milk"], traces: ["en:nuts"], known: true });
    // vacío con ingredientes = sin alérgenos declarados; vacío sin ingredientes = desconocido (nunca «seguro»)
    expect(allergensFromOff({ allergens_tags: [], traces_tags: [], ingredients_n: 5 })?.known).toBe(true);
    expect(allergensFromOff({ allergens_tags: [], traces_tags: [] })?.known).toBe(false);
    expect(allergensFromOff({ allergens_tags: [], ingredients_n: "0" })?.known).toBe(false);
    expect(allergensFromOff({})).toBeNull();
  });

  it("cruce: contiene / trazas / sin datos; sin lista no avisa nada", () => {
    const milk = readFoodAllergens({ tags: ["en:milk"], traces: ["en:nuts"], known: true });
    expect(allergenCheck(["en:milk"], milk)).toEqual({ contains: ["en:milk"], traces: [], unknown: false });
    expect(allergenCheck(["en:nuts"], milk)).toEqual({ contains: [], traces: ["en:nuts"], unknown: false });
    expect(allergenCheck(["en:eggs"], milk)).toEqual({ contains: [], traces: [], unknown: false });
    expect(allergenCheck(["en:eggs"], null).unknown).toBe(true);
    expect(allergenCheck(["en:eggs"], { tags: [], traces: [], known: false }).unknown).toBe(true);
    expect(allergenCheck([], null)).toEqual({ contains: [], traces: [], unknown: false });
  });

  it("textos: avisa, y «sin datos» solo si hay lista", () => {
    expect(warningText(allergenCheck(["en:milk"], readFoodAllergens({ tags: ["en:milk"], known: true })))).toBe("Contiene: Leche");
    expect(warningText(allergenCheck(["en:milk"], null))).toBe("Sin datos de alérgenos de este alimento");
    expect(warningText(allergenCheck(["en:milk"], { tags: [], traces: [], known: true }))).toBeNull();
  });

  it("receta: unión de ingredientes; uno sin datos la deja «sin datos» aunque otro coincida", () => {
    const c = combineChecks([
      { contains: ["en:milk"], traces: [], unknown: false },
      { contains: [], traces: ["en:milk", "en:nuts"], unknown: false },
      { contains: [], traces: [], unknown: true },
    ]);
    expect(c).toEqual({ contains: ["en:milk"], traces: ["en:nuts"], unknown: true });
    expect(warningText(c)).toContain("faltan datos");
  });

  it("alimento propio: lo declarado es known aunque esté vacío; lo raro se descarta", () => {
    expect(ownFoodAllergens([], [])).toEqual({ tags: [], traces: [], known: true });
    expect(ownFoodAllergens(["en:eggs", "x"], ["en:eggs"])).toEqual({ tags: ["en:eggs"], traces: [], known: true });
    expect(readFoodAllergens("basura")).toBeNull();
  });
});
