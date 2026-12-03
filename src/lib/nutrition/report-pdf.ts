/**
 * NC11 · Informe de nutrición en PDF para una profesional (HTML A4 autocontenido; lo convierte `renderPdf`).
 * Solo dieta: sin peso, energía disponible, ISAK, recuperación, nombre ni email. Sin JS, sin URL ni datos de la instalación.
 * Media = suma / días con registro; sin dato = «sin datos», nunca 0. Puro.
 */
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { formatDate } from "@/lib/format";

import { STATUS_LABEL, type GoalRow } from "./nutrient-goals";
import { formatNutrient, NUTRIENT_GROUPS } from "./nutrients";
import type { NutritionReport } from "./report";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const d = (iso: string) => formatDate(iso, { day: "numeric", month: "short", year: "numeric" });

export type PdfReport = Pick<NutritionReport, "from" | "to" | "days" | "logged" | "missing" | "missingRanges" | "avg" | "table"> & { rows: GoalRow[] };

export function renderNutritionReportHtml(r: PdfReport): string {
  const known = r.rows.filter((x) => x.avg != null);
  const none = r.rows.filter((x) => x.avg == null);
  const goal = (x: GoalRow) => [x.min != null ? `mín. ${formatNutrient(x.min, x.unit)}` : null, x.max != null ? `máx. ${formatNutrient(x.max, x.unit)}` : null].filter(Boolean).join(" · ") || "—";
  const groups = NUTRIENT_GROUPS.map((g) => {
    const rows = known.filter((x) => x.group === g.id);
    if (!rows.length) return "";
    return `<h3>${esc(g.label)}</h3><table><thead><tr><th>Nutriente</th><th>Media diaria</th><th>Objetivo</th><th>Estado</th></tr></thead><tbody>${rows
      .map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(formatNutrient(x.avg as number, x.unit))}</td><td>${esc(goal(x))}</td><td>${esc(STATUS_LABEL[x.status] || "—")}</td></tr>`)
      .join("")}</tbody></table>`;
  }).join("");
  const by = r.table.by === "day" ? "día" : "mes";
  const periods = r.table.periods
    .map((p) => `<tr><td>${esc(p.label)}</td><td>${p.logged} de ${p.days}</td><td>${p.avg ? `${p.avg.kcal} kcal` : "sin datos"}</td><td>${p.avg ? esc(`${formatNutrient(p.avg.proteinG, "g")} / ${formatNutrient(p.avg.carbsG, "g")} / ${formatNutrient(p.avg.fatG, "g")}`) : "—"}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe de nutrición</title><style>
@page{size:A4;margin:16mm 14mm 18mm}body{font-family:Helvetica,Arial,sans-serif;font-size:10.5px;color:#111;line-height:1.4}
h1{font-size:20px;margin:0 0 2px}h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #999;padding-bottom:2px}h3{font-size:11px;margin:10px 0 4px;text-transform:uppercase;color:#444}
table{width:100%;border-collapse:collapse;margin-bottom:6px;page-break-inside:auto}tr{page-break-inside:avoid}th,td{border:1px solid #bbb;padding:3px 5px;text-align:left}th{background:#eee}
.note{color:#444;font-size:9.5px}</style></head><body>
<h1>Informe de nutrición</h1>
<p>Periodo: <strong>${esc(d(r.from))} – ${esc(d(r.to))}</strong> · Días con registro: <strong>${r.logged.length} de ${r.days}</strong></p>
<h2>Resumen</h2>
${r.avg ? `<p>Media diaria (solo días con registro): <strong>${r.avg.kcal} kcal</strong> · proteínas ${esc(formatNutrient(r.avg.proteinG, "g"))} · hidratos netos ${esc(formatNutrient(r.avg.carbsG, "g"))} · grasas ${esc(formatNutrient(r.avg.fatG, "g"))}.</p>` : "<p>No hay nada anotado en este periodo.</p>"}
<p>${r.missing.length ? `Días sin registro (no cuentan en la media): ${esc(r.missing.length <= 31 ? r.missingRanges.join(" · ") : `${r.missing.length} días`)}.` : "Todos los días del periodo tienen algo anotado."}</p>
${r.avg ? `<h2>Nutrientes frente a los objetivos</h2>${groups}${none.length ? `<p class="note">Sin datos en el periodo: ${esc(none.map((x) => x.label).join(", "))}.</p>` : ""}` : ""}
<h2>Detalle por ${by}</h2>
<table><thead><tr><th>${by === "día" ? "Día" : "Mes"}</th><th>Registro</th><th>Energía</th><th>Prot. / hidr. / grasas</th></tr></thead><tbody>${periods}</tbody></table>
<h2>Método</h2>
<p class="note">Media = suma ÷ días con registro; los días sin registro se excluyen y se nombran. Un nutriente que ninguna toma trae figura como «sin datos», nunca como 0. Hidratos netos (la etiqueta de la UE ya excluye la fibra). Objetivos: los propios de la persona o, por defecto, las referencias de la EFSA para adultos. Datos anotados por la propia persona; orientativo, no sustituye a la valoración profesional.</p>
<p class="note">${esc(AUTHORSHIP_NOTICE)}</p>
</body></html>`;
}
