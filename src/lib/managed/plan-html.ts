import { formatDate } from "@/lib/format";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import type { PlanBlock, PlanRow } from "@/lib/planning/plan-import/types";
import { esc } from "@/lib/report/render";

/**
 * v3.11 E5 · El plan de una ficha en HTML autocontenido (sin JavaScript ni recursos externos): el mismo para el enlace público,
 * la impresión y el PDF. Solo el alias y el plan: ni nombre real, ni notas de la ficha, ni marcas, ni salud. Puro.
 */
export interface FichaPlanDay {
  date: string | null;
  title: string;
  durationMin: number | null;
  competition: boolean;
  blocks: PlanBlock[];
}
export interface FichaPlan {
  alias: string;
  today: string;
  mesos: Array<{ code: string; name: string; start: string; end: string; intro: Array<{ title: string | null; text: string }>; annexes: Array<{ title: string | null; text: string }>; weeks: Array<{ label: string; text: string; days: FichaPlanDay[] }> }>;
  competitions: Array<{ date: string; title: string }>;
}

const empty = (s: string) => !s || s === "-";
const d = (iso: string, opts?: Intl.DateTimeFormatOptions) => formatDate(new Date(`${iso}T00:00:00Z`), opts);
const para = (s: string) => esc(s).replace(/\r?\n/g, "<br>");

function row(r: PlanRow): string {
  const load = r.kg && r.kg !== r.load ? `${r.load} · ${r.kg}` : r.load;
  const cell = (label: string, v: string) => `<td data-l="${label}">${empty(v) ? "—" : esc(v)}</td>`;
  return `<tr${r.ramp ? ' class="ramp"' : ""}><th scope="row">${r.ramp ? "↳ " : ""}${esc(r.exercise)}${empty(r.how) ? "" : `<span class="how">${esc(r.how)}</span>`}</th>${cell("Series", r.sets)}${cell("Carga", load)}${cell("RIR", r.rir)}${cell("Desc.", r.rest)}</tr>`;
}

function block(b: PlanBlock): string {
  if (b.kind === "why") return "";
  if (b.kind === "text") return `<p>${b.title ? `<strong>${esc(b.title)}</strong> ` : ""}${para(b.text)}</p>`;
  if (!b.rows.length) return "";
  return `<table><thead><tr><th scope="col">Ejercicio</th><th scope="col">Series</th><th scope="col">Carga</th><th scope="col">RIR</th><th scope="col">Desc.</th></tr></thead><tbody>${b.rows.map(row).join("")}</tbody></table>`;
}

const day = (x: FichaPlanDay) =>
  `<article><h4>${x.date ? `${esc(d(x.date, { weekday: "long", day: "numeric", month: "long" }))} · ` : ""}${esc(x.title)}${x.competition ? " · competición" : ""}</h4>${x.durationMin ? `<p class="note">~${x.durationMin} min</p>` : ""}${x.blocks.map(block).join("")}</article>`;

const sections = (title: string, list: Array<{ title: string | null; text: string }>, open: boolean) =>
  list.length ? `<details${open ? " open" : ""}><summary>${title}</summary>${list.map((s) => `${s.title ? `<h4>${esc(s.title)}</h4>` : ""}<p>${para(s.text)}</p>`).join("")}</details>` : "";

/**
 * @param opts.print Todo desplegado (impresión y PDF). Sin él, solo la semana en curso (o la primera que venga).
 * @param opts.icsHref Enlace relativo al calendario (solo en el enlace público).
 * @param opts.expires Día en que caduca el enlace.
 */
export function renderFichaPlanHtml(p: FichaPlan, opts: { print: boolean; icsHref?: string; expires?: string }): string {
  const hasDay = (w: { days: FichaPlanDay[] }) => w.days.some((x) => x.date && x.date >= p.today);
  const current = p.mesos.flatMap((m) => m.weeks).find(hasDay);
  const mesos = p.mesos
    .map(
      (m) => `<section><h2>${esc(m.name)}</h2><p class="note">${esc(d(m.start))} – ${esc(d(m.end))}</p>${sections("Cómo leer el plan", m.intro, opts.print)}${m.weeks
        .map((w) => `<details${opts.print || w === current ? " open" : ""}><summary>${esc(w.label)}</summary>${w.text ? `<p class="note">${para(w.text)}</p>` : ""}${w.days.map(day).join("")}</details>`)
        .join("")}${sections("Anexos", m.annexes, opts.print)}</section>`,
    )
    .join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Plan de entrenamiento</title><style>
@page{size:A4;margin:16mm 14mm 18mm}
:root{color-scheme:${opts.print ? "light" : "light dark"};--fg:#111;--muted:#444;--bg:#fff;--line:#999}
${opts.print ? "" : "@media (prefers-color-scheme:dark){:root{--fg:#f2f2f2;--muted:#c4c4c4;--bg:#111;--line:#777}}"}
*{box-sizing:border-box}body{margin:0 auto;max-width:46rem;padding:1rem;background:var(--bg);color:var(--fg);font:${opts.print ? "11px" : "16px"}/1.45 system-ui,Helvetica,Arial,sans-serif;overflow-wrap:anywhere}
h1{font-size:1.5em;margin:0 0 .2em}h2{font-size:1.25em;margin:1.4em 0 .2em}h4{font-size:1em;margin:1em 0 .3em}p{margin:.3em 0}
.note{color:var(--muted);font-size:.9em}a{color:inherit}.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 1em;border:1px solid var(--line);border-radius:.5em;font-weight:600;text-decoration:none}
details{border:1px solid var(--line);border-radius:.5em;margin:.5em 0;padding:0 .75em}summary{min-height:44px;display:flex;align-items:center;font-weight:600;cursor:pointer}details[open]{padding-bottom:.75em}
article{break-inside:avoid;border-top:1px solid var(--line);margin-top:.5em}
table{width:100%;border-collapse:collapse;margin:.4em 0}th,td{text-align:left;vertical-align:top;border-bottom:1px solid var(--line);padding:.35em .4em .35em 0}thead th{font-size:.85em;color:var(--muted)}.how{display:block;font-weight:400;color:var(--muted);font-size:.9em}.ramp{color:var(--muted)}
@media screen and (max-width:32rem){thead{display:none}tr{display:block;border-bottom:1px solid var(--line);padding:.4em 0}tbody th,td{display:block;border:0;padding:.1em 0}td::before{content:attr(data-l) ": ";color:var(--muted)}}
</style></head><body><main>
<h1>Plan de ${esc(p.alias)}</h1>
${opts.icsHref ? `<p><a class="btn" href="${esc(opts.icsHref)}">Añadir a mi calendario</a></p>` : ""}
${p.competitions.length ? `<h2>Próximas competiciones</h2><ul>${p.competitions.map((c) => `<li>${esc(d(c.date))} · ${esc(c.title)}</li>`).join("")}</ul>` : ""}
${mesos || "<p>Ahora mismo no hay ningún plan activo.</p>"}
</main><footer><p class="note">${opts.expires ? `Solo lectura. Este enlace caduca el ${esc(d(opts.expires))}; quien lo tenga puede ver el plan. ` : ""}${esc(AUTHORSHIP_NOTICE)}</p></footer></body></html>`;
}
