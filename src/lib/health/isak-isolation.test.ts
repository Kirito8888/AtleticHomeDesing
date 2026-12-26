import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

/** La composición corporal es salud cifrada: nada de IA, entrenadora, informe semanal ni .ics la toca. */
describe("aislamiento de la composición corporal", () => {
  const PATTERN = /health\/isak|bodyComposition|isak-service/;
  const all = files("src").filter((f) => !f.startsWith("src/generated/"));
  const isolated = all.filter((f) => /(^|\/)(ai|ai-plan|coach|calendar|ics)(\/|-|\.)/.test(f.replace("src/lib/", "").replace("src/app/api/", "")) || /weekly|report|\.ics|prompt/.test(f));

  it("hay ficheros de IA/coach/informe que vigilar", () => {
    expect(isolated.length).toBeGreaterThan(5);
  });
  it("ninguno de ellos la importa ni la consulta", () => {
    const bad = isolated.filter((f) => PATTERN.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
  it("solo la usan su servicio, sus rutas, la página, la exportación/restauración, la rotación, los gráficos y el basal de su dueña", () => {
    const users = all.filter((f) => PATTERN.test(readFileSync(f, "utf8")) && !/health\/isak/.test(f));
    expect(users.sort()).toEqual(
      [
        "src/app/api/health/body-composition/import/route.ts",
        "src/app/api/health/body-composition/route.ts",
        "src/app/api/health/body-composition/preview/route.ts",
        "src/lib/account/export-modules.ts",
        "src/lib/account/restore.ts",
        "src/lib/account/service.ts",
        "src/lib/charts/charts-service.ts", // NC5: gráficos personalizados, solo de la dueña
        "src/lib/health/ffm-service.ts", // NC10a: masa libre de grasa (basal y disponibilidad energética), solo de la dueña
        "src/lib/privacy/health-erase.ts", // v3.15: borrarlo todo al retirar el consentimiento (no lee nada)
        "src/lib/privacy/health-tables.ts",
        "src/lib/security/rotate.ts",
        "src/app/(app)/nutrition/composition/page.tsx",
        "src/components/nutrition/body-composition-charts.tsx",
        "src/components/nutrition/composition-evolution-chart.tsx",
        "src/components/nutrition/body-composition-import.tsx",
        "src/components/nutrition/body-composition.tsx",
      ].sort(),
    );
  });
});
