// AT9 · Plan en JSON versionado a 390 px: un JSON mal formado dice el campo; la v1 enseña los kg calculados con la RM
// actual y se acepta; la v2 enseña qué días cambian y qué kg suben o bajan antes de aceptar, sin tocar lo ya hecho;
// reimportar la misma versión no cambia nada; otra cuenta no ve ni toca el plan; axe en claro, oscuro y .hc.
// AT10 · exportar la semana desde /training en markdown y JSON (pie de autoría), reimportar el JSON = nada que importar
// y sin retirar la otra semana; dolor y zonas solo con sensitive=1; otra cuenta 404 / sin nada de la dueña.
// Datos sintéticos (`src/lib/planning/plan-import/__fixtures__`).
//   BASE_URL=http://localhost:3000 npm run e2e:plan-json
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const fixture = (v: 1 | 2) => readFileSync(`src/lib/planning/plan-import/__fixtures__/plan-sintetico-v${v}.json`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("pjme");
const other = mkUser("pjoth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const myId = uid(me.email);
psql(`update "User" set "onboardedAt"=now() where id in ('${myId}','${uid(other.email)}')`);

const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  p.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};

const openSheet = async (p: Page) => {
  await p.goto(B + "/planning", { waitUntil: "load" });
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Importar plan" }).click();
  await p.locator("#plan-file").waitFor();
};
const upload = async (p: Page, name: string, buffer: Buffer) => {
  await p.locator("#plan-file").setInputFiles({ name, mimeType: "application/json", buffer });
  const preview = p.getByLabel("Vista previa del plan");
  await preview.waitFor({ timeout: 30_000 });
  await p.waitForTimeout(300);
  return preview;
};
const sessions = () => psql(`select to_char(date,'YYYY-MM-DD')||' '||status||' '||title from "TrainingSession" where "userId"='${myId}' order by date`);
const version = () => psql(`select coalesce(version,'') from "PlanMeso" where "userId"='${myId}' and code='J1'`);

const p = await mk(me);
// RM sintéticas (la vista previa calcula los kg con ellas)
for (const [name, kg] of [
  ["Sentadilla", 100],
  ["Press banca", 80],
] as const)
  need((await p.request.post(B + "/api/training/rm", { data: { name, kg } })).ok(), `no se guardó la RM de ${name}`);

// 1) JSON mal formado → no se importa y dice el campo
await openSheet(p);
const bad = JSON.parse(fixture(1).toString("utf8"));
bad.semanas[1].dias[0].bloques[0].filas[0].pctRM = 80;
bad.semanas[0].dias[0].fecha = "2027-02-30";
let preview = await upload(p, "malo.json", Buffer.from(JSON.stringify(bad)));
const skipped = await p.getByTestId("plan-skipped").innerText();
need(skipped.includes("semanas[1].dias[0].bloques[0].filas[0]: clave desconocida «pctRM»"), `falta el error con ruta (clave): ${skipped}`);
need(skipped.includes("semanas[0].dias[0].fecha: esa fecha no existe"), `falta el error con ruta (fecha): ${skipped}`);
need(await preview.getByRole("button", { name: "Nada nuevo que importar" }).isDisabled(), "con un JSON malo se puede importar");
need(psql(`select count(*) from "PlanMeso" where "userId"='${myId}'`) === "0", "un JSON malo creó datos");
log("JSON malo: errores con la ruta del campo y nada importado");

// 2) v1: vista previa con los kg calculados → aceptar
preview = await upload(p, "plan-v1.json", fixture(1));
const diff = p.getByTestId("plan-day-diff");
const v1Text = await diff.innerText();
need(/Sentadilla · 3 × 5 · 75 % = 75 kg/.test(v1Text), `faltan los kg de la sentadilla: ${v1Text}`);
need(/Press banca · 3 × 6 · 70 % = 55 kg/.test(v1Text), `faltan los kg del press: ${v1Text}`);
need(/Remo con barra · 3 × 8 · 40 kg/.test(v1Text), `falta la carga en kg: ${v1Text}`);
need((await diff.locator('[data-status="new"]').count()) === 3, "deberían ser 3 días nuevos");
await p.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/plan-json-01-v1.png`, fullPage: true });
await preview.getByRole("button", { name: "Importar 3 días" }).click();
await p.getByText(/Plan importado/).first().waitFor({ timeout: 30_000 });
await p.waitForTimeout(800);
need(version() === "1", `versión guardada: ${version()}`);
need(sessions() === "2027-01-04 PLANNED Fuerza A\n2027-01-06 PLANNED Técnica de lanzamiento\n2027-01-11 PLANNED Fuerza B", `sesiones tras v1: ${sessions()}`);
log("v1 con kg calculados, aceptada");

// La sesión de la semana 2 ya está hecha (no debe tocarse)
psql(`update "TrainingSession" set status='COMPLETED', title='Fuerza B hecha', "sessionRpe"=7 where "userId"='${myId}' and date='2027-01-11'`);

// 3) Reimportar la misma versión → nada que importar
await openSheet(p);
preview = await upload(p, "plan-v1.json", fixture(1));
need(await preview.getByRole("button", { name: "Nada nuevo que importar" }).isDisabled(), "reimportar la v1 ofrece cambios");
need((await preview.innerText()).includes("Ningún día cambia"), "debería decir que ningún día cambia");
log("misma versión: nada que importar");

// 4) v2: qué días cambian y qué kg suben o bajan, antes de aceptar
preview = await upload(p, "plan-v2.json", fixture(2));
const v2 = await preview.innerText();
need(/versión 1 → 2/.test(v2), `no se ve el cambio de versión: ${v2}`);
const up = await p.locator('[data-kg-change="up"]').allInnerTexts();
need(up.length === 1 && /Press banca: 55 kg → 60 kg/.test(up[0]), `kg que suben: ${up.join(" | ")}`);
const down = await p.locator('[data-kg-change="down"]').allInnerTexts();
need(down.length === 1 && /Sentadilla: 75 kg → 70 kg/.test(down[0]), `kg que bajan: ${down.join(" | ")}`);
const cap = await p.locator("[data-throw-cap]").allInnerTexts();
need(cap.length === 1 && /Tope de lanzamientos: 30 → 25/.test(cap[0]), `tope que cambia: ${cap.join(" | ")}`);
need((await p.locator('[data-status="changed"]').count()) === 2, "deberían cambiar 2 días");
need((await p.locator('[data-status="done"]').count()) === 1, "falta el día hecho que no se toca");
need(version() === "1" && sessions().includes("2027-01-11 COMPLETED Fuerza B hecha"), "la vista previa cambió algo");
await p.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/plan-json-02-v2.png`, fullPage: true });
await preview.getByRole("button", { name: "Importar 3 días" }).click();
await p.getByText(/Plan importado/).first().waitFor({ timeout: 30_000 });
await p.waitForTimeout(800);
need(version() === "2", `versión tras v2: ${version()}`);
need(sessions() === "2027-01-04 PLANNED Fuerza A\n2027-01-06 PLANNED Técnica de lanzamiento\n2027-01-11 COMPLETED Fuerza B hecha", `sesiones tras v2: ${sessions()}`);
log("v2: días y kg que cambian a la vista; lo hecho intacto");

// 4b) AT10 · exportar la semana del 4 al 10 de enero: markdown y JSON desde /training
const zone = `ZonaE2E${stamp}`;
const zr = await p.request.post(B + "/api/recovery/morning/zones", { data: { name: zone, side: "none", days: [1, 2, 3, 4, 5, 6, 7] } });
need(zr.ok(), `no se creó la zona (${zr.status()})`);
const zoneId = ((await zr.json()) as { id: string }).id;
const tech = psql(`select id from "TrainingSession" where "userId"='${myId}' and date='2027-01-06'`);
psql(`update "TrainingSession" set status='COMPLETED', "sessionRpe"=6, "durationSec"=4200 where id='${tech}'`);
psql(`insert into "TechnicalSession"(id,"sessionId",event,"quickCounts") values ('e2e-wk-${stamp}','${tech}','JAVELIN','{"FULL":20,"WARMUP":6}')`);
const pr = await p.request.post(B + `/api/training/sessions/${tech}/pain`, { data: { moment: "DURING", zones: { [zoneId]: 4 } } });
need(pr.ok(), `no se guardó el dolor (${pr.status()})`);
await p.goto(B + "/training", { waitUntil: "load" });
await p.getByText("Exportar la semana").click();
await p.getByLabel("Cualquier día de la semana").fill("2027-01-06");
const grab = async (testId: string) => {
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByTestId(testId).click()]);
  return { name: dl.suggestedFilename(), text: readFileSync((await dl.path())!, "utf8") };
};
// Desde arriba: Playwright desplaza la página al pulsar y, según dónde pare, la cabecera fija tapa a medias la tira de
// la semana y axe lo cuenta como «botón pequeño» (aleatorio). Se mide lo mismo, sin nada debajo de la cabecera.
await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
errors.push(...(await a11y(p, "exportar la semana (/training)", WCAG22)));
const smallWk = await smallTargets(p, "details");
need(!smallWk.length, `controles < 44 px en «Exportar la semana»: ${smallWk.join(", ")}`);
const md = await grab("week-export-md");
writeFileSync(`${process.env.SHOTS_DIR ?? "/tmp"}/plan-json-semana.md`, md.text);
need(md.name === "atlenza-semana-2027-01-04.md", `nombre del markdown: ${md.name}`);
need(md.text.includes("# Semana del 4 al 10 de enero de 2027"), "markdown sin título de la semana");
need(/\| Sentadilla \| 3 × 5 \| 7\d % \|/.test(md.text) && md.text.includes("## Hecho") && md.text.includes("Lanzamientos: 26 en total"), `markdown sin plan, hecho o lanzamientos:\n${md.text.slice(0, 1500)}`);
need(md.text.includes("| Calentamiento | 6 |") && md.text.includes("sRPE: 6"), "markdown sin lanzamientos por tipo o sRPE");
need(!md.text.includes(zone), "el markdown trae la zona sin sensitive=1");
const js = await grab("week-export-json");
const wj = JSON.parse(js.text) as { format: string; notice: string; parcial: unknown; registro: { salud?: unknown; plan: { perdidas: string[] } } };
need(wj.format === "atlenza-plan" && JSON.stringify(wj.parcial) === '{"desde":"2027-01-04","hasta":"2027-01-10"}', `JSON sin formato de plan o sin parcial: ${js.text.slice(0, 300)}`);
need(md.text.includes(wj.notice) && wj.notice.length > 20, "el pie de autoría no es el mismo en markdown y JSON");
need(!wj.registro.salud && !js.text.includes(zone), "el JSON trae salud sin sensitive=1");
need(wj.registro.plan.perdidas.length === 0, `pérdidas en el plan: ${wj.registro.plan.perdidas.join(" | ")}`);
await p.getByLabel("Incluir dolor, zonas y medidas (datos de salud)").check();
const jsH = await grab("week-export-json");
need(jsH.text.includes(zone) && jsH.text.includes('"dolorSesion"'), "con sensitive=1 falta el dolor por zona");
// Reimportar el JSON exportado: nada que importar y la semana 2 sigue
const daysBefore = psql(`select string_agg(id||"updatedAt"::text, ',' order by key) from "PlanDay" where "userId"='${myId}'`);
await openSheet(p);
preview = await upload(p, js.name, Buffer.from(js.text));
need(await preview.getByRole("button", { name: "Nada nuevo que importar" }).isDisabled(), "reimportar la semana exportada ofrece cambios");
need((await p.locator('[data-status="removed"]').count()) === 0, "reimportar la semana retiraría días de otra semana");
need(psql(`select string_agg(id||"updatedAt"::text, ',' order by key) from "PlanDay" where "userId"='${myId}'`) === daysBefore, "la vista previa tocó el plan");
await p.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/plan-json-03-semana.png`, fullPage: true });
log("AT10: semana en markdown y JSON, reimportable sin cambios; salud solo con sensitive=1");

// 5) Otra cuenta: su vista previa no ve el plan ajeno y no puede importar en la cuenta ajena
const o = await mk(other);
const form = (athleteId?: string) => ({ multipart: { files: { name: "plan-v2.json", mimeType: "application/json", buffer: fixture(2) }, ...(athleteId ? { athleteId } : {}) } });
const op = await o.request.post(B + "/api/planning/import", form());
const oj = (await op.json()) as { mesos: Array<{ previousVersion: string | null; diff: { created: number } }> };
need(op.ok() && oj.mesos[0].previousVersion === null && oj.mesos[0].diff.created === 3, "otra cuenta ve el plan ajeno en su vista previa");
const foreign = await o.request.post(B + "/api/planning/import?commit=1", form(myId));
need([403, 404].includes(foreign.status()), `importar en cuenta ajena debería dar 403/404 (da ${foreign.status()})`);
need(version() === "2", "otra cuenta cambió el plan");
const ow = await o.request.get(B + "/api/training/week/export?week=2027-01-06&format=json&sensitive=1");
const owText = await ow.text();
need(ow.ok() && !owText.includes("Fuerza A") && !owText.includes(zone) && JSON.parse(owText).format === "atlenza-semana", "otra cuenta ve la semana de la dueña");
need((await o.request.get(B + `/api/training/week/export?week=2027-01-06&format=md&athleteId=${myId}`)).status() === 404, "pedir la semana de otra cuenta no da 404");
log("otra cuenta aislada");

// 6) axe, 44 px y sin desbordes con la vista previa abierta
const check = async (page: Page, tag: string) => {
  await openSheet(page);
  await upload(page, "plan-v2.json", fixture(2));
  errors.push(...(await a11y(page, `importar plan JSON (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  const small = await smallTargets(page, "[role=dialog]");
  need(!small.length, `controles < 44 px (${tag}): ${small.join(", ")}`);
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
await o.context().close();
const d = await mk(me, "dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK plan-json");
