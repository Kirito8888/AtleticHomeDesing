import { describe, expect, it } from "vitest";

import { MICRO_INFO, microTargets } from "./micros";

describe("objetivos de micronutrientes (claves antiguas)", () => {
  it("los propios ganan; si no, la referencia según el sexo del perfil", () => {
    const t = microTargets({ calciumMg: 1200 }, "MALE");
    expect(t.calciumMg).toBe(1200);
    expect(t.ironMg).toBe(MICRO_INFO.ironMg.ref.male);
    expect(microTargets({}, null).ironMg).toBe(MICRO_INFO.ironMg.ref.female);
  });
});
