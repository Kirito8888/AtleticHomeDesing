import { describe, expect, it } from "vitest";

import { bothSides, FIGURE_GROUPS, groupOf, splitId, structureLabel, structureName } from "./names";
import { STRUCTURE_IDS } from "./palette";

describe("nombres de la figura", () => {
  const bases = new Set([...STRUCTURE_IDS].map((id) => splitId(id).base));

  it("todas las estructuras tienen nombre y cada una está en un solo grupo", () => {
    expect([...bases].filter((b) => !structureName(b))).toEqual([]);
    const all = FIGURE_GROUPS.flatMap((g) => Object.keys(g.members));
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((b) => !bases.has(b))).toEqual([]);
  });

  it("los nombres no se repiten", () => {
    const names = FIGURE_GROUPS.flatMap((g) => Object.values(g.members));
    expect(new Set(names).size).toBe(names.length);
  });

  it("dice el grupo y el lado de la persona", () => {
    expect(structureLabel("vastus_lateralis_r")).toBe("Vasto lateral (cuádriceps), lado derecho");
    expect(structureLabel("trapezius_upper_l")).toBe("Trapecio superior, lado izquierdo");
    expect(structureLabel("sternum")).toBe("Esternón");
    expect(groupOf("soleus")?.label).toBe("Gemelos");
  });

  it("bothSides da los dos lados y respeta la línea media", () => {
    expect(bothSides(["soleus", "sternum", "no_existe"], STRUCTURE_IDS)).toEqual(["soleus_l", "soleus_r", "sternum"]);
  });
});
