import { describe, expect, it } from "vitest";

import { readCatalog } from "../../../prisma/catalog/import";
import { type ExerciseOption, mergeCatalog, searchExercises } from "./exercise-search";

const catalog: ExerciseOption[] = readCatalog().map(({ key, ...e }) => ({ ...e, id: key }) as unknown as ExerciseOption);
const names = (q: Parameters<typeof searchExercises>[1], list = catalog) => searchExercises(list, q).map((e) => e.name);

describe("buscar ejercicios", () => {
  it("sin tildes ni mayúsculas, en cualquier orden y por alias", () => {
    expect(names({ q: "JALON pecho" })[0]).toBe("Jalón al pecho");
    expect(names({ q: "pecho jalon" })).toContain("Jalón al pecho");
    expect(names({ q: "lat pulldown" })[0]).toBe("Jalón al pecho");
    expect(names({ q: "sentadilla" })[0]).toBe("Sentadilla trasera con barra"); // alias exacto
    expect(names({ q: "zzz" })).toEqual([]);
  });

  it("los recientes van antes que los propios y estos antes que el catálogo, salvo el nombre exacto", () => {
    const e = (id: string, name: string, x: Partial<ExerciseOption> = {}): ExerciseOption => ({ id, name, bodyweightFactor: 0, ...x });
    const known = [e("a", "Remo mío", { mine: true }), e("b", "Remo de ayer", { recent: 1 }), e("c", "Remo de hoy", { recent: 0 })];
    const all = mergeCatalog(known, [e("c", "Remo de hoy"), e("d", "Remo"), e("f", "Remo alto")]);
    expect(all).toHaveLength(5);
    expect(names({ q: "remo" }, all)).toEqual(["Remo", "Remo de hoy", "Remo de ayer", "Remo mío", "Remo alto"]);
    expect(names({}, all).slice(0, 3)).toEqual(["Remo de hoy", "Remo de ayer", "Remo mío"]);
  });

  it("filtra por músculo principal, equipo y movimiento a la vez", () => {
    const r = searchExercises(catalog, { muscle: "ADDUCTORS" });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.primaryDetail!.includes("ADDUCTORS"))).toBe(true);
    const s = searchExercises(catalog, { muscle: "QUADS", equipment: "BARBELL", pattern: "SQUAT" });
    expect(s.map((e) => e.name)).toContain("Sentadilla trasera con barra");
    expect(s.every((e) => e.equipment!.includes("BARBELL") && e.pattern === "SQUAT")).toBe(true);
  });

  it("los propios se filtran por su grupo y por con qué se cargan", () => {
    const own: ExerciseOption[] = [{ id: "x", name: "Mío", bodyweightFactor: 0, primaryMuscle: "BACK", loadType: "CABLE", mine: true }];
    expect(searchExercises(own, { muscle: "LATS", equipment: "CABLE_MACHINE" })).toHaveLength(1);
    expect(searchExercises(own, { muscle: "CHEST" })).toHaveLength(0);
  });
});
