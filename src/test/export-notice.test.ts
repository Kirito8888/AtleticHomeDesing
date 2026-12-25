// v3.2 N (V3-L02 p5): todas las exportaciones llevan el pie de autoría, idéntico y sin datos de la instalación.
import { describe, expect, it } from "vitest";

import { shapeExport } from "@/lib/account/export-modules";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { renderFichaPlanHtml } from "@/lib/managed/plan-html";
import { buildIcs } from "@/lib/planning/ics";
import { renderNutritionReportHtml } from "@/lib/nutrition/report-pdf";
import { renderReport } from "@/lib/report/render";
import { renderManualHtml } from "@/lib/study/practical-manual";

/** El .ics pliega las líneas a 75 octetos: se deshace antes de comparar. */
const unfold = (s: string) => s.replace(/\r\n[ \t]/g, "");
const INSTALLATION = /https?:\/\/|localhost|127\.0\.0\.1|\b\d{1,3}(\.\d{1,3}){3}\b/;

import { buildRulesFile } from "@/lib/rules/rules-file";
import { emptyByKind } from "@/lib/training/throw-count";
import { buildWeekJson, renderWeekMarkdown, type WeekData } from "@/lib/training/week-export";

const week: WeekData = {
  monday: "2030-01-07",
  sunday: "2030-01-13",
  exportedAt: "2030-01-14T00:00:00Z",
  notice: AUTHORSHIP_NOTICE,
  mesos: [],
  jsonMeso: null,
  sessions: [],
  privateSkipped: 0,
  week: { counted: 0, all: 0, byKind: emptyByKind(), configured: false, cap: null },
  alerts: [],
  alertsDay: null,
  health: null,
};

describe("pie de autoría en las exportaciones", () => {
  it(".ics", () => {
    const ics = unfold(buildIcs("Plan", [{ uid: "1", title: "Sesión", start: new Date("2026-10-01T08:00:00Z"), end: null, allDay: false } as never]));
    expect(ics).toContain(`X-WR-CALDESC:${AUTHORSHIP_NOTICE}`);
    expect(ics).not.toMatch(INSTALLATION);
  });
  it("plan de una ficha (E5): enlace público, impresión y PDF con el mismo pie y sin datos de la instalación", () => {
    const plan = { alias: "A", today: "2030-01-07", mesos: [], competitions: [] };
    for (const html of [renderFichaPlanHtml(plan, { print: true }), renderFichaPlanHtml(plan, { print: false, icsHref: "t/ics", expires: "2030-02-01" })]) {
      expect(html).toContain(AUTHORSHIP_NOTICE);
      expect(html).not.toMatch(INSTALLATION);
    }
  });
  it("informe semanal compartido", () => {
    const html = renderReport({ athlete: "A", from: "2026-10-05", to: "2026-10-11", expiresAt: "2026-10-14", weeks: [], sessions: [], marks: [], controls: [], injuries: null });
    expect(html).toContain(AUTHORSHIP_NOTICE);
    expect(html).not.toMatch(INSTALLATION);
  });
  it("exportación JSON", () => {
    expect(shapeExport({ user: {} }, { modules: [], sensitive: false }).notice).toBe(AUTHORSHIP_NOTICE);
  });
  it("reglas JSON (el fichero lo lleva y no trae datos de la instalación)", () => {
    const f = buildRulesFile([], { notice: AUTHORSHIP_NOTICE, exportedAt: "2030-01-01T00:00:00Z" });
    expect(f.notice).toBe(AUTHORSHIP_NOTICE);
    expect(JSON.stringify(f)).not.toMatch(INSTALLATION);
  });
  it("semana exportada (AT10): markdown y JSON con el mismo pie y sin datos de la instalación", () => {
    const md = renderWeekMarkdown(week);
    const json = buildWeekJson(week);
    expect(md).toContain(AUTHORSHIP_NOTICE);
    expect(json.notice).toBe(AUTHORSHIP_NOTICE);
    expect(md).not.toMatch(INSTALLATION);
    expect(JSON.stringify(json)).not.toMatch(INSTALLATION);
  });
  it("informe de nutrición PDF (HTML de origen: pie en el cuerpo y sin datos de la instalación)", () => {
    const html = renderNutritionReportHtml({ from: "2026-12-01", to: "2026-12-07", days: 7, logged: [], missing: [], missingRanges: [], avg: null, rows: [], table: { by: "day", periods: [] } });
    expect(html).toContain(AUTHORSHIP_NOTICE);
    expect(html).not.toMatch(INSTALLATION);
  });
  it("manual PDF (HTML de origen sin pie propio: lo pone el pie de página de Chromium)", () => {
    // El pie va en `pdf-render.ts` (footerTemplate); aquí solo se asegura que el HTML no cuele datos de la instalación
    expect(renderManualHtml({ title: "M", sections: [] } as never)).not.toMatch(INSTALLATION);
  });
});
