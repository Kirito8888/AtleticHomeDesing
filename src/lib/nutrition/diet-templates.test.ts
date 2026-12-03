import { describe, expect, it } from "vitest";

import { dayPlanSchema } from "@/lib/rules/prefs";

import { DIET_TEMPLATES, templateDraft, templatePlan } from "./diet-templates";

describe("plantillas de dieta (NC8)", () => {
  it("cada plantilla es un DayPlan válido y rellena los 7 días", () => {
    for (const t of DIET_TEMPLATES) {
      expect(dayPlanSchema.safeParse(t.day).success).toBe(true);
      expect(Object.keys(templatePlan(t.id).byWeekday)).toHaveLength(7);
    }
  });
  it("solo la cetogénica queda fuera para menores", () => {
    expect(DIET_TEMPLATES.filter((t) => !t.minorAllowed).map((t) => t.id)).toEqual(["keto"]);
  });
  it("la cetogénica fija 30 g de hidratos y la grasa absorbe el resto", () => {
    const [rest] = templateDraft({ id: "keto", autoKcal: 2400, weightKg: 70 });
    expect(rest.result.ok && rest.result.carbsG).toBe(30);
    expect(rest.result.ok && rest.result.proteinG).toBe(112);
    expect(rest.result.ok && rest.result.fatG).toBeGreaterThan(150);
  });
  it("baja en hidratos con mínimos de hidratos altos avisa y no recorta", () => {
    const long = templateDraft({ id: "low-carb", autoKcal: 2400, weightKg: 70 })[1];
    expect(long.result.ok).toBe(true);
    if (long.result.ok) {
      expect(long.result.warnings.some((w) => w.startsWith("Los hidratos quedan"))).toBe(true);
      expect(long.result.carbsG).toBeGreaterThan(0);
    }
  });
  it("sin peso, los g/kg no se inventan: explica qué falta", () => {
    const [rest] = templateDraft({ id: "high-protein", autoKcal: 2400, weightKg: null });
    expect(rest.result.ok).toBe(false);
  });
});
