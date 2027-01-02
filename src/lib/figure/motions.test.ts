import { existsSync, readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MOTION_BY_KEY, motionFor } from "./motions";
import { RIG } from "./rig.generated";

const catalog = JSON.parse(readFileSync("prisma/catalog/exercises.json", "utf8")) as Array<{ key: string; name: string; equipment: string[] }>;

describe("movimientos de la figura (v3.29 F7)", () => {
  it("cada movimiento va en un ejercicio y es ese mismo, sin carga", () => {
    const rows = Object.entries(MOTION_BY_KEY).map(([key, id]) => [id, catalog.find((e) => e.key === key)] as const);
    expect(Object.fromEntries(rows.map(([id, e]) => [id, e?.name]))).toEqual({
      squat: "Sentadilla sin carga",
      chin_up: "Dominadas supinas",
      push_up: "Flexiones",
      jumping_jack: "Salto de tijera",
      pike_push_up: "Flexiones en pica",
      crunch: "Crunch",
    });
    for (const [, e] of rows) expect(e!.equipment.filter((x) => !["BODYWEIGHT", "PULL_UP_BAR"].includes(x))).toEqual([]);
  });

  it("sin clave de catálogo o con otra, ninguno", () => {
    expect(motionFor(null)).toBeUndefined();
    expect(motionFor("mk:784")).toBeUndefined();
  });

  it("hay un fichero por cuerpo, ninguno sobra y todos se usan", () => {
    const files = Object.values(RIG.motions).flatMap((m) => Object.values(m.files));
    for (const f of files) expect(existsSync(`public${f}`), f).toBe(true);
    expect(readdirSync("public/figure").filter((f) => f.includes("-move-")).sort()).toEqual(files.map((f) => f.replace("/figure/", "")).sort());
    expect(Object.keys(RIG.motions).sort()).toEqual(Object.values(MOTION_BY_KEY).sort());
  });
});
