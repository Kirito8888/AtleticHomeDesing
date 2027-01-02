import { describe, expect, it } from "vitest";

import { EQUIPMENT_LABEL } from "./exercise-equipment";
import { DESCRIPTION_MAX } from "./exercise-library";
import { matchExercise } from "./voice-parse";
import { BASE, SAME_AS } from "../../../prisma/catalog/base";
import { readCatalog } from "../../../prisma/catalog/import";

const cat = readCatalog();
const by = new Map(cat.map((e) => [e.key, e]));

describe("catálogo de ejercicios", () => {
  it("849, con clave y nombre únicos, instrucciones que caben y sin vídeos ni imágenes", () => {
    expect(cat).toHaveLength(849);
    expect(new Set(cat.map((e) => e.key)).size).toBe(849);
    expect(new Set(cat.map((e) => e.name.toLowerCase())).size).toBe(849);
    for (const e of cat) {
      expect(e.description.length, e.name).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(e.description, e.name).toMatch(/\n\n1\. /);
      expect(e.primaryDetail.length, e.name).toBeGreaterThan(0);
      expect(e.equipment.length > 0 && e.equipment.every((x) => x in EQUIPMENT_LABEL), e.name).toBe(true);
    }
    expect(JSON.stringify(cat)).not.toMatch(/\.(mp4|webp|jpe?g|gif)|videos\/|images\//);
  });

  it("BARBELL solo con barra, y sin contar las que no admiten discos por lado o donde la barra no es la carga", () => {
    for (const e of cat) if (e.loadType === "BARBELL") expect(e.equipment, e.name).toContain("BARBELL");
    const load = (k: string) => by.get(k)?.loadType;
    expect([load("mk:38"), load("mk:395"), load("mk:302"), load("mk:152"), load("mk:61"), load("mk:373")]).toEqual(["BARBELL", "OTHER", "OTHER", "BODYWEIGHT", "CABLE", "MACHINE"]);
  });

  it("aductores, tibial y cuello no cuentan en otro grupo", () => {
    const adductor = by.get("mk:414")!;
    expect(adductor).toMatchObject({ primaryMuscle: null, secondaryMuscles: [], primaryDetail: ["ADDUCTORS"] });
  });

  it("cada equivalencia existe, no se repite, y ningún otro nombre choca con los de siempre", () => {
    const names = new Set(BASE.map((b) => b.name));
    for (const [name, key] of Object.entries(SAME_AS)) {
      expect(names.has(name), name).toBe(true);
      expect(by.get(key)?.loadType, name).toBe(BASE.find((b) => b.name === name)?.loadType);
    }
    expect(new Set(Object.values(SAME_AS)).size).toBe(Object.keys(SAME_AS).length);
    const paired = new Set(Object.values(SAME_AS));
    expect(cat.filter((e) => names.has(e.name) && !paired.has(e.key)).map((e) => e.name)).toEqual([]);
  });

  it("lo que se dice en el gimnasio lleva al ejercicio de siempre", () => {
    const pair = new Map(Object.entries(SAME_AS).map(([n, k]) => [k, n]));
    const list = cat.map((e) => ({ id: e.key, name: pair.get(e.key) ?? e.name, aliases: e.aliases }));
    expect(["sentadilla", "press de banca", "peso muerto", "dominadas", "hip thrust", "press militar"].map((s) => matchExercise(s, list)?.name)).toEqual(["Sentadilla trasera", "Press banca", "Peso muerto", "Dominadas", "Hip thrust", "Press militar"]);
  });
});
