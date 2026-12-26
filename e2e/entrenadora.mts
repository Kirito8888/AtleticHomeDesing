// E2E v3.3 E3: cartera de atletas (con y sin cuenta) en un móvil de 390 px.
// Alta de una ficha en una pantalla, lista con búsqueda y filtro, ficha con «Ahora», archivar, «Planificar varios»
// con la ficha, y aislamiento: otra entrenadora y una atleta no ven ni tocan fichas ajenas.
//   BASE_URL=http://localhost:3000 npm run e2e:entrenadora
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

import { strToU8, zipSync } from "fflate";
import { chromium, type Page } from "playwright-core";

import { mesoPdf } from "../src/test/plan-fixtures";
import { a11y, filledActions, hScroll, setLargeHc, smallTargets, WCAG22 } from "./a11y.mjs";

mkdirSync(process.env.SHOTS_DIR ?? "e2e/screenshots", { recursive: true });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const fail = (m: string) => errors.push(m);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ipSeq = 140;
const newPage = async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ipSeq++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => fail(`pageerror ${p.url()}: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !/40[0134]|409|422/.test(m.text())) fail(`console ${p.url()}: ${m.text()}`);
  });
  p.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 500) fail(`HTTP ${r.status()} ${r.url()}`);
  });
  return p;
};
const go = async (p: Page, u: string) => {
  await p.goto(B + u, { waitUntil: "load" });
  await p.waitForTimeout(300);
};
const user = (...a: string[]) => execFileSync("npm", ["run", "-s", "user", "--", ...a], { encoding: "utf8" });
const newUser = (email: string, name: string, role: string) => {
  const pw = user("create", email, "--name", name, "--role", role, "--accept-terms").match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error(`no se pudo crear ${email}`);
  return pw;
};
const login = async (p: Page, email: string, pw: string) => {
  await go(p, "/login");
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login")), p.click("button[type=submit]")]);
};
const status = (p: Page, url: string, method = "GET", body?: unknown) =>
  p.evaluate(async ([u, m, b]) => (await fetch(u as string, { method: m as string, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).status, [url, method, body] as const);

const text = (p: Page, url: string) => p.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, body: await r.text() }; }, url);

const run = Date.now();
const mail = (k: string) => `${k}-${run}@e2e.test`;
const pw = { coa: newUser(mail("coa"), "Entrenadora", "COACH"), oth: newUser(mail("oth"), "Otra entrenadora", "COACH"), ath: newUser(mail("ath"), "Atleta", "ATHLETE") };

// 1. Lista vacía y alta en una pantalla
const coa = await newPage();
await login(coa, mail("coa"), pw.coa);
await go(coa, "/coach/athletes");
if (!(await coa.getByTestId("athletes-empty").isVisible())) fail("sin mensaje de lista vacía");
if ((await filledActions(coa)) !== 1) fail(`lista: se esperaba 1 acción rellena y hay ${await filledActions(coa)}`);
const t0 = Date.now();
await coa.getByTestId("new-athlete").click();
const submit = coa.getByRole("button", { name: "Añadir atleta" });
if (!(await submit.isDisabled())) fail("«Añadir atleta» no está desactivado sin conformidad");
await coa.getByLabel("Alias").fill("Atleta Vallas");
await coa.getByLabel("Categoría").fill("Sub-18");
await coa.getByLabel("Disciplina").fill("Vallas");
await coa.getByLabel("Grupo").fill("Tarde");
if (!/nombre real/i.test(await coa.locator("[data-slot=sheet-content]").innerText())) fail("falta el aviso de no escribir el nombre real");
for (const v of await a11y(coa, "alta de ficha (hoja abierta)", WCAG22)) fail(v);
await coa.getByRole("checkbox").check();
await Promise.all([coa.waitForURL(/\/coach\/athletes\/[^/]+$/), submit.click()]);
const fichaId = coa.url().split("/").pop()!;
if (Date.now() - t0 > 60_000) fail("el alta tardó más de 1 minuto");
await coa.getByTestId("ficha-now").waitFor();
if (!/Sin plan activo/.test(await coa.getByTestId("ficha-now").innerText())) fail("la ficha nueva no dice «Sin plan activo»");
log("alta de una ficha en una pantalla");

// 2. Lista: la ficha sale «sin cuenta»; búsqueda y filtro por grupo
await go(coa, "/coach/athletes");
const row = coa.getByTestId("athlete-row").filter({ hasText: "Atleta Vallas" });
if (!/sin cuenta/.test(await row.innerText())) fail("la fila no dice «sin cuenta»");
await coa.fill("#athlete-q", "zzz");
if (!(await coa.getByTestId("athletes-empty").isVisible())) fail("la búsqueda sin resultados no avisa");
await coa.fill("#athlete-q", "vallas");
if ((await coa.getByTestId("athlete-row").count()) !== 1) fail("la búsqueda no encuentra la ficha");
await coa.fill("#athlete-q", "");
await coa.selectOption("#athlete-group", "Tarde");
if ((await coa.getByTestId("athlete-row").count()) !== 1) fail("el filtro por grupo no la deja");
log("lista con búsqueda y filtro");

// 3. Móvil: una acción rellena, ≥ 44 px, sin scroll horizontal, axe, letra grande + contraste alto
for (const u of ["/coach/athletes", `/coach/athletes/${fichaId}`]) {
  await go(coa, u);
  if ((await filledActions(coa)) > 1) fail(`${u}: más de una acción rellena`);
  const bad = await smallTargets(coa, "main", { includeInline: true });
  if (bad.length) fail(`${u}: objetivos < 44 px: ${bad.join(", ")}`);
  if (await hScroll(coa)) fail(`${u}: scroll horizontal`);
  for (const v of await a11y(coa, u, WCAG22)) fail(v);
  await setLargeHc(coa, true);
  await go(coa, u);
  if (await hScroll(coa)) fail(`${u} (letra 130 + hc): scroll horizontal`);
  const bad2 = await smallTargets(coa, "main", { includeInline: true });
  if (bad2.length) fail(`${u} (letra 130 + hc): objetivos < 44 px: ${bad2.join(", ")}`);
  for (const v of await a11y(coa, `${u} (letra 130 + hc)`, WCAG22)) fail(v);
  await setLargeHc(coa, false);
}
log("390 px: una acción principal, ≥ 44 px, letra grande + hc, axe");

// 4. «Planificar» lleva a «Planificar varios» con la ficha como atleta asignable
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByRole("link", { name: /Planificar/ }).click();
await coa.waitForURL(/\/coach\/multi/);
if (!/Atleta Vallas/.test(await coa.locator("main").innerText())) fail("«Planificar varios» no lista la ficha");
log("la ficha es asignable en «Planificar varios»");

// 5. Aislamiento: otra entrenadora y una atleta
const oth = await newPage();
await login(oth, mail("oth"), pw.oth);
await go(oth, "/coach/athletes");
if (/Atleta Vallas/.test(await oth.locator("main").innerText())) fail("otra entrenadora ve la ficha en su lista");
if ((await (await oth.goto(B + `/coach/athletes/${fichaId}`))?.status()) !== 404) fail("otra entrenadora no recibe 404 en la ficha");
if ((await status(oth, `/api/coach/athletes/${fichaId}`, "PATCH", { archived: true })) !== 404) fail("otra entrenadora puede archivar la ficha");
const ath = await newPage();
await login(ath, mail("ath"), pw.ath);
if ((await status(ath, "/api/coach/athletes")) !== 403) fail("una atleta lee la cartera de entrenadora");
if ((await status(ath, "/api/coach/athletes", "POST", { alias: "x", category: "Sub-18", consent: true })) !== 403) fail("una atleta crea fichas");
await go(ath, "/coach/athletes");
if (new URL(ath.url()).pathname.startsWith("/coach")) fail("una atleta se queda en /coach/athletes");
log("aislamiento: otra entrenadora (404) y atleta (403)");


// 5b. Importar un Word de mesociclo en la ficha (documento SINTÉTICO) y ver el plan completo
const madridDay = (offset: number) => new Date(Date.parse(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }) + "T00:00:00Z") + offset * 864e5);
const nextMonday = (() => {
  let d = madridDay(7);
  while (d.getUTCDay() !== 1) d = new Date(d.getTime() + 864e5);
  return d;
})();
const dm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const full = (d: Date) => `${dm(d)}/${d.getUTCFullYear()}`;
const wed = new Date(nextMonday.getTime() + 2 * 864e5);
const fri = new Date(nextMonday.getTime() + 4 * 864e5);
const xp = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const xt = (rows: string[][]) => `<w:tbl>${rows.map((r) => `<w:tr>${r.map((c) => `<w:tc>${xp(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
const HEAD = ["Ejercicio", "Series", "Reps", "RIR", "Desc.", "Tempo", "Serie 1 kg×reps"];
const docBody = [
  xp("Mesociclo 9 · 1 semana · Hipertrofia"),
  xt([["Nombre:", "Persona E2E Ficticia"], ["Inicio:", `Lunes ${full(nextMonday)}`], ["Días:", "Lunes y miércoles · unos 70 min"]]),
  xp("Cómo leer tu plan"), xp("El RIR es cuántas repeticiones te quedan."),
  xt([[`SEMANA 1`, "Bloque 1 · Hipertrofia", `CARGA · ${dm(nextMonday)}-${dm(fri)}`]]),
  xp(`LUNES ${dm(nextMonday)} · Día A · Cadena anterior`), xt([HEAD, ["Prensa E2E de piernas", "3", "8-10", "2", "2:30", "3-1-1-0", ""]]),
  xp(`MIÉRCOLES ${dm(wed)} · Día B · Cadena posterior`), xt([HEAD, ["Remo E2E en máquina", "3", "8-10", "2", "2:00", "3-0-1-0", ""]]),
  xp("Medidas"), xp("Por la mañana, con la misma cinta."),
].join("");
const docx = Buffer.from(zipSync({ "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${docBody}</w:body></w:document>`) }));

await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-plan").locator("summary").click();
await coa.getByTestId("ficha-import").click();
await coa.setInputFiles("#plan-file", { name: "plan.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: docx });
await coa.getByLabel("Vista previa del plan").waitFor();
const prevText = await coa.getByLabel("Vista previa del plan").innerText();
if (!/2\s*días/.test(prevText) || !/2 ejercicios/.test(prevText)) fail(`vista previa del Word: ${prevText.slice(0, 160)}`);
if (/Persona E2E/.test(await coa.locator("body").innerText())) fail("el nombre de la cabecera del Word aparece en pantalla");
await coa.getByRole("button", { name: /Importar 2 días/ }).click();
await coa.getByText(/Plan importado: 2 días/).waitFor();
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-plan-link").waitFor();
await Promise.all([coa.waitForURL(/\/plan$/), coa.getByTestId("ficha-plan-link").click()]);
await coa.getByTestId("plan-meso").waitFor();
const planHtml = await coa.locator("main").innerHTML();
for (const need of ["Prensa E2E de piernas", "Remo E2E en máquina", "2:30", "3-1-1-0", "Cómo leer tu plan", "Medidas"]) if (!planHtml.includes(need)) fail(`el plan de la ficha no muestra «${need}»`);
if (/Persona E2E/.test(planHtml)) fail("el nombre de la cabecera quedó guardado en el plan");
await coa.locator("[data-testid=plan-week] summary").first().click();
if (await hScroll(coa)) fail("plan de la ficha: scroll horizontal");
const badPlan = await smallTargets(coa, "main", { includeInline: true });
if (badPlan.length) fail(`plan de la ficha: objetivos < 44 px: ${badPlan.join(", ")}`);
for (const v of await a11y(coa, "plan de la ficha", WCAG22)) fail(v);
await go(coa, `/coach/athletes/${fichaId}`);
if (!/Plan activo hasta/.test(await coa.getByTestId("ficha-now").innerText())) fail("la ficha no dice «Plan activo hasta»");
if ((await (await oth.goto(B + `/coach/athletes/${fichaId}/plan`))?.status()) !== 404) fail("otra entrenadora ve el plan de la ficha");
const impStatus = await oth.evaluate(async (id) => {
  const f = new FormData();
  f.append("files", new File([new Uint8Array([1, 2, 3])], "x.docx"));
  f.append("athleteId", id);
  return (await fetch("/api/planning/import", { method: "POST", body: f })).status;
}, fichaId);
if (impStatus !== 403) fail(`otra entrenadora importó en la ficha (${impStatus})`);
log("Word importado en la ficha: vista previa, plan completo y sin el nombre de la cabecera");

// 5c. E4 · PDF en la ficha con aviso del nombre real; semana tipo copiada como borrador y activada por la entrenadora; plan a mano
const check = async (what: string) => {
  if (await hScroll(coa)) fail(`${what}: scroll horizontal`);
  const bad = await smallTargets(coa, "main", { includeInline: true });
  if (bad.length) fail(`${what}: objetivos < 44 px: ${bad.join(", ")}`);
  if ((await filledActions(coa)) > 1) fail(`${what}: más de una acción rellena`);
  for (const v of await a11y(coa, what, WCAG22)) fail(v);
};
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-plan").locator("summary").click();
await coa.getByTestId("ficha-import").click();
await coa.setInputFiles("#plan-file", { name: "M5.pdf", mimeType: "application/pdf", buffer: Buffer.from(mesoPdf("Persona Ficticia")) });
await coa.getByTestId("plan-name-warnings").waitFor(); // solo la línea «Atleta:»
await coa.getByLabel("Nombre real de la atleta (opcional)").fill("Persona Ficticia");
await coa.getByRole("button", { name: "Buscar en el plan" }).click();
await coa.getByTestId("plan-name-warnings").locator("li").nth(1).waitFor();
if ((await coa.getByTestId("plan-name-warnings").locator("li").count()) !== 2) fail("faltan avisos del nombre real en el PDF");
for (const v of await a11y(coa, "importar PDF en la ficha (hoja abierta)", WCAG22)) fail(v);
await coa.setInputFiles("#plan-file", { name: "M5.pdf", mimeType: "application/pdf", buffer: Buffer.from(mesoPdf()) });
await coa.getByTestId("plan-name-warnings").waitFor({ state: "detached" });
await coa.getByRole("button", { name: /Importar \d+ días/ }).click();
await coa.getByText(/Plan importado/).waitFor();
await go(coa, `/coach/athletes/${fichaId}/plan`);
if (!/M5 · /.test(await coa.locator("main").innerText())) fail("el PDF no entró en la ficha");
log("E4: PDF en la ficha con aviso del nombre real");

const post = (url: string, body: unknown) => coa.evaluate(async ([u, b]) => { const r = await fetch(u as string, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; }, [url, body] as const);
const iso = nextMonday.toISOString().slice(0, 10);
const mine = await post("/api/planning/manual", { name: "Plantilla E2E", start: iso, weeks: 1, weekdays: [0, 3], type: "STRENGTH" });
await post(`/api/planning/manual/${mine.body.code}/week-template`, { name: "Semana E2E", week: 1 });
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-plan").locator("summary").click();
await check("ficha con la sección «Plan» abierta");
await Promise.all([coa.waitForURL(/\/coach\/multi\?athlete=/), coa.getByTestId("ficha-copy").click()]);
if (!(await coa.getByRole("checkbox", { name: /Atleta Vallas/ }).isChecked())) fail("«Copiar» no llega con la ficha marcada");
await coa.getByLabel("Desde el día").fill(new Date(nextMonday.getTime() + 28 * 864e5).toISOString().slice(0, 10));
await coa.getByRole("button", { name: /Previsualizar/ }).click();
await coa.getByRole("checkbox", { name: /Confirmo crear un borrador/ }).check();
await coa.getByRole("button", { name: /Asignar a 1/ }).click();
await coa.getByTestId("multi-result").waitFor();
await Promise.all([coa.waitForURL(new RegExp(`/coach/athletes/${fichaId}/plan$`)), coa.getByRole("link", { name: "Plan de Atleta Vallas" }).click()]);
await coa.getByTestId("ficha-activate").waitFor();
await check("plan de la ficha con un borrador");
await coa.getByTestId("ficha-activate").click();
await coa.getByText(/Plan activado: 2 sesiones/).waitFor();
await coa.getByTestId("ficha-activate").waitFor({ state: "detached" });
log("E4: semana tipo copiada como borrador y activada en la ficha");

await go(coa, `/coach/athletes/${fichaId}/plan/new`);
await coa.getByLabel("Nombre del plan").fill("A mano E2E");
await coa.getByLabel("Empieza").fill(new Date(nextMonday.getTime() + 56 * 864e5).toISOString().slice(0, 10));
await Promise.all([coa.waitForURL(new RegExp(`/coach/athletes/${fichaId}/plan$`)), coa.getByRole("button", { name: "Crear plan" }).click()]);
const manualMeso = coa.getByTestId("plan-meso").filter({ hasText: "A mano E2E" });
await manualMeso.waitFor();
await manualMeso.getByTestId("plan-week").first().evaluate((d) => ((d as HTMLDetailsElement).open = true)); // la semana en curso ya sale abierta
await Promise.all([coa.waitForURL(/\/plan\/day\//), manualMeso.getByRole("link", { name: /^Editar / }).first().click()]);
const dayUrl = new URL(coa.url()).pathname;
await coa.getByRole("button", { name: "+ Ejercicio" }).click();
await coa.getByLabel("Ejercicio 1", { exact: true }).fill("Sentadilla E2E");
await coa.getByLabel("Series 1", { exact: true }).fill("3 × 5");
await Promise.all([coa.waitForURL(new RegExp(`/coach/athletes/${fichaId}/plan$`)), coa.getByRole("button", { name: "Guardar día" }).click()]);
if (!(await coa.locator("main").innerHTML()).includes("Sentadilla E2E")) fail("el día editado no sale en el plan de la ficha");
for (const u of [`/coach/athletes/${fichaId}/plan/new`, dayUrl]) if ((await (await oth.goto(B + u))?.status()) !== 404) fail(`otra entrenadora abre ${u}`);
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-comps").locator("summary").click();
await coa.getByLabel("Competición", { exact: true }).fill("Control E2E");
await coa.getByLabel("Fecha", { exact: true }).fill(new Date(nextMonday.getTime() + 34 * 864e5).toISOString().slice(0, 10));
await coa.getByRole("button", { name: "Añadir", exact: true }).click();
await coa.getByTestId("ficha-comps").getByText(/Control E2E/).first().waitFor();
await coa.getByRole("button", { name: "Aplicar el afinamiento" }).waitFor();
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-comps").locator("summary").click();
for (const v of await a11y(coa, "competiciones de la ficha", WCAG22)) fail(v);
if ((await smallTargets(coa, "main", { includeInline: true })).length) fail("competiciones de la ficha: objetivos < 44 px");
log("E4: plan a mano, edición de un día y competición con afinamiento");

// 5d. E5 · entrega: PDF, impresión, enlace público sin cuenta (página y .ics), revocar
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-delivery").locator("summary").click();
await check("entregar a la atleta");
const pdfRes = await coa.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, magic: String.fromCharCode(...b.slice(0, 5)), size: b.length }; }, (await coa.getByTestId("ficha-pdf").getAttribute("href"))!);
if (pdfRes.status !== 200 || pdfRes.magic !== "%PDF-" || pdfRes.size < 5000) fail(`PDF del plan: ${JSON.stringify(pdfRes)}`);
const printUrl = (await coa.getByTestId("ficha-print").getAttribute("href"))!;
if (!(await text(coa, printUrl)).body.includes("Plan de Atleta Vallas")) fail("la hoja de impresión no lleva el alias");
for (const u of [printUrl, (await coa.getByTestId("ficha-pdf").getAttribute("href"))!, `/api/coach/athletes/${fichaId}/plan-links`]) if ((await status(oth, u)) !== 404) fail(`otra entrenadora no recibe 404 en ${u}`);
if ((await status(coa, `/api/coach/athletes/${fichaId}/plan-links`, "POST", { days: 91 })) !== 400) fail("se admite un enlace de más de 90 días");
if ((await coa.getByLabel("Caduca en (días)").inputValue()) !== "30") fail("el enlace no propone 30 días");
await coa.getByRole("button", { name: "Crear enlace" }).click();
await coa.getByTestId("plan-link-created").waitFor();
await coa.getByTestId("plan-links").waitFor();
await check("enlace creado");
const planUrl = new URL(await coa.getByTestId("plan-link-url").inputValue()).pathname;
const icsUrl = new URL(await coa.getByTestId("plan-link-ics").inputValue()).pathname;
const athPhone = await newPage(); // móvil de la atleta: contexto nuevo, sin sesión
const opened = await athPhone.goto(B + planUrl);
if (opened?.status() !== 200) fail(`el enlace público da ${opened?.status()}`);
const pub = await athPhone.locator("body").innerText();
if (!/Plan de Atleta Vallas/.test(pub) || !/Día A/.test(pub)) fail("el enlace público no enseña el plan");
if (/Persona|Sub-18|A mano E2E/.test(await athPhone.content())) fail("el enlace público enseña el nombre, la categoría o un borrador");
if (await hScroll(athPhone)) fail("enlace público: scroll horizontal");
const badPub = await smallTargets(athPhone, "main", { includeInline: true });
if (badPub.length) fail(`enlace público: objetivos < 44 px: ${badPub.join(", ")}`);
for (const scheme of ["light", "dark"] as const) {
  await athPhone.emulateMedia({ colorScheme: scheme });
  for (const v of await a11y(athPhone, `enlace público (${scheme})`, WCAG22)) fail(v);
}
if (process.env.SHOTS_DIR) await athPhone.screenshot({ path: `${process.env.SHOTS_DIR}/plan-publico.png`, fullPage: true });
const cal = await athPhone.request.get(B + icsUrl);
if (cal.status() !== 200 || !/BEGIN:VEVENT/.test(await cal.text())) fail("el .ics del enlace no trae el plan");
if ((await cal.text()).includes("Vallas")) fail("el .ics lleva el alias");
if ((await athPhone.request.get(`${B}/api/coach/athletes/${fichaId}/plan-links`)).status() !== 401) fail("los enlaces se listan sin sesión");
await coa.getByRole("button", { name: /^Revocar el enlace/ }).click();
await coa.getByTestId("plan-links").waitFor({ state: "detached" });
if ((await athPhone.goto(B + planUrl))?.status() !== 404) fail("el enlace revocado sigue abriéndose");
if ((await athPhone.request.get(B + icsUrl)).status() !== 404) fail("el .ics revocado sigue abriéndose");
log("E5: PDF, impresión, enlace sin cuenta, .ics y revocar");

// 5e. E6 · seguimiento: hecha + RPE en 2 toques desde la ficha, no hecha en 1, corregir, marcas, tests, carga y comparativa
const sql = (q: string) => execFileSync("psql", [process.env.DATABASE_URL!.split("?")[0], "-qAt", "-c", q], { encoding: "utf8" }).trim();
const dayIso = (o: number) => madridDay(o).toISOString().slice(0, 10);
const addSession = (o: number, title: string) => post(`/api/training/sessions?athleteId=${fichaId}`, { date: dayIso(o), type: "MIXED", status: "PLANNED", durationSec: 3600, title });
await addSession(-1, "Rodaje E2E");
await addSession(-2, "Pesas E2E");
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("track-pending").waitFor();
await check("ficha con sesiones por anotar");
await coa.getByRole("button", { name: /^Hecha: Rodaje E2E/ }).click(); // toque 1
await coa.getByTestId("track-rpe").waitFor();
await check("RPE de la sesión");
if (process.env.SHOTS_DIR) await coa.screenshot({ path: `${process.env.SHOTS_DIR}/ficha-rpe.png` });
await coa.getByRole("button", { name: "RPE 6", exact: true }).click(); // toque 2
await coa.getByTestId("track-rpe").waitFor({ state: "detached" });
await coa.getByRole("button", { name: /^No hecha: Pesas E2E/ }).click();
await coa.getByTestId("track-pending").waitFor({ state: "detached" });
if (sql(`select string_agg(status || coalesce("sessionRpe"::text, '-'), ',' order by title) from "TrainingSession" where "userId" = '${fichaId}' and title in ('Pesas E2E', 'Rodaje E2E')`) !== "SKIPPED-,COMPLETED6") fail("la sesión no quedó hecha con RPE 6 y la otra no hecha");
await Promise.all([coa.waitForURL(/\/seguimiento$/), coa.getByTestId("ficha-tracking-link").click()]);
if (!/50 %/.test(await coa.getByTestId("track-compliance").innerText())) fail("el cumplimiento no es 50 %");
if (!/Fitness/.test(await coa.getByTestId("track-load").innerText())) fail("sin PMC en la ficha");
await coa.getByTestId("track-load").locator("summary").first().click();
await coa.getByText("TSS diario").waitFor();
if (/VFC|Sueño|Readiness/i.test(await coa.locator("main").innerText())) fail("el seguimiento de la ficha habla de recuperación");
await coa.getByTestId("track-add-mark").locator("summary").click();
await coa.getByLabel("Distancia (m)").fill("100");
await coa.getByLabel("Tiempo", { exact: true }).fill("12,34");
await coa.getByRole("button", { name: "Añadir marca" }).click();
await coa.getByTestId("track-marks").getByText("12,34 s").first().waitFor();
await coa.getByTestId("track-add-test").locator("summary").click();
await coa.getByLabel(/^Resultado \(/).fill("4,2");
await coa.getByRole("button", { name: "Añadir test" }).click();
await coa.getByTestId("track-tests").getByText(/Último 4,2/).waitFor();
const hist = coa.getByTestId("track-history").filter({ hasText: "Rodaje E2E" });
await hist.locator("summary").click();
await hist.getByLabel("Minutos").fill("45");
await hist.getByRole("textbox", { name: "Nota" }).fill("Buen ritmo");
await hist.getByRole("button", { name: "Guardar sesión" }).click();
await hist.getByText(/45′/).waitFor();
for (const scheme of ["light", "dark"] as const) {
  await coa.emulateMedia({ colorScheme: scheme });
  await check(`seguimiento (${scheme})`);
}
await coa.emulateMedia({ colorScheme: "light" });
if (process.env.SHOTS_DIR) await coa.screenshot({ path: `${process.env.SHOTS_DIR}/ficha-seguimiento.png`, fullPage: true });
await setLargeHc(coa, true);
await go(coa, `/coach/athletes/${fichaId}/seguimiento`);
await check("seguimiento (letra 130 + hc)");
await setLargeHc(coa, false);
if ((await (await oth.goto(B + `/coach/athletes/${fichaId}/seguimiento`))?.status()) !== 404) fail("otra entrenadora ve el seguimiento");
const sid = sql(`select id from "TrainingSession" where "userId"='${fichaId}' and title='Rodaje E2E'`);
if ((await status(oth, `/api/coach/athletes/${fichaId}/sessions/${sid}`, "PATCH", { status: "SKIPPED" })) !== 404) fail("otra entrenadora anota en la ficha");
await go(coa, "/coach");
if (!/Atleta Vallas[\s\S]*50 %/.test(await coa.getByTestId("fichas-compare").innerText())) fail("la comparativa no trae la ficha");
await check("comparativa con fichas");
log("E6: hecha + RPE en 2 toques, no hecha, corregir, marcas, tests, carga, cumplimiento y comparativa");

// 5f. E8 · panel: plan que acaba, sin plan, competición conjunta, aviso sin registro con plazo propio y entrada desde «Hoy»
const f2 = (await post("/api/coach/athletes", { alias: "Atleta Dos", category: "Sub-20", consent: true })).body;
const f2Id: string = f2.userId ?? f2.id ?? sql(`select "userId" from "ManagedAthlete" where alias='Atleta Dos' order by "createdAt" desc limit 1`);
await post(`/api/planning/events?athleteId=${f2Id}`, { type: "COMPETITION", title: "Control E2E", startAt: new Date(nextMonday.getTime() + 34 * 864e5).toISOString().slice(0, 10) });
await go(coa, "/");
await coa.getByTestId("today-coach").waitFor();
if ((await smallTargets(coa, "main", { includeInline: true })).length) fail("«Hoy» de la entrenadora: objetivos < 44 px");
if ((await filledActions(coa)) > 1) fail("«Hoy» de la entrenadora: más de una acción rellena");
await Promise.all([coa.waitForURL(/\/coach\/athletes$/), coa.getByTestId("today-coach").click()]);
await coa.getByTestId("coach-panel").waitFor();
if (!/Atleta Dos/.test(await coa.getByTestId("panel-noplan").innerText()) || /Atleta Vallas/.test(await coa.getByTestId("panel-noplan").innerText())) fail("«Sin plan activo» no acierta");
if (!/Control E2E[\s\S]*Atleta Dos, Atleta Vallas/.test(await coa.getByTestId("panel-competitions").innerText())) fail("la competición conjunta no reúne a las dos");
if (await coa.getByTestId("panel-silent").count()) fail("avisa sin registro sin plazo configurado");
sql(`update "ManagedAthlete" set "createdAt" = now() - interval '20 days' where "userId" = '${f2Id}'`);
await coa.getByTestId("nolog-config").locator("summary").click();
await coa.getByLabel("Avisarme tras (días) sin anotar nada").fill("10");
await coa.getByRole("button", { name: "Guardar días" }).click();
await coa.getByTestId("panel-silent").getByText("Atleta Dos").waitFor();
if (/Atleta Vallas/.test(await coa.getByTestId("panel-silent").innerText())) fail("avisa de una ficha con registro de ayer");
for (const scheme of ["light", "dark"] as const) {
  await coa.emulateMedia({ colorScheme: scheme });
  await check(`panel (${scheme})`);
}
await coa.emulateMedia({ colorScheme: "light" });
await setLargeHc(coa, true);
await go(coa, "/coach/athletes");
await check("panel (letra 130 + hc)");
await setLargeHc(coa, false);
await go(coa, "/coach/athletes");
if (process.env.SHOTS_DIR) await coa.screenshot({ path: `${process.env.SHOTS_DIR}/panel.png`, fullPage: true });
await go(oth, "/coach/athletes");
if (/Control E2E|Atleta Dos/.test(await oth.locator("main").innerText())) fail("otra entrenadora ve el panel ajeno");
await go(ath, "/");
if (await ath.getByTestId("today-coach").count()) fail("una atleta ve la entrada de entrenadora en «Hoy»");
log("E8: panel, calendario conjunto, aviso sin registro y entrada desde «Hoy»");

// 5g. E9 · cuotas: apunte, pagada, borrador del ingreso → aceptar, resumen del mes
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-fees").locator("summary").click();
await coa.getByLabel("Concepto").fill("Mensualidad Atleta Vallas");
await coa.getByLabel("Importe (€)").fill("25,50");
await coa.getByRole("button", { name: "Apuntar cuota" }).click();
const feeRow = coa.getByTestId("fee-row").filter({ hasText: "Mensualidad" });
await feeRow.waitFor();
await feeRow.getByRole("button", { name: /^Pagada hoy/ }).click();
await feeRow.getByText(/Pagada el/).waitFor();
const coaId = sql(`select id from "User" where email = '${mail("coa")}'`);
if (sql(`select count(*) from "FinancialTransaction" where "userId" = '${coaId}'`) !== "0") fail("marcar pagada escribe en Finanzas sin aceptar");
await post("/api/finance/accounts", { name: "Banco E2E", type: "ASSET" });
await feeRow.getByRole("button", { name: /^Pasar a Finanzas/ }).click();
await coa.getByTestId("fee-draft").waitFor();
if (/vallas/i.test(await coa.getByLabel("Descripción (sin el alias)").inputValue())) fail("el borrador del ingreso propone el alias");
await check("borrador del ingreso");
await coa.getByRole("button", { name: "Aceptar ingreso" }).click();
await feeRow.getByText(/en Finanzas/).waitFor();
if (sql(`select count(*) from "FinancialTransaction" where "userId" = '${coaId}' and kind = 'INCOME' and description not ilike '%vallas%'`) !== "1") fail("el ingreso no quedó en Finanzas, o lleva el alias");
await coa.getByLabel("Concepto").fill("Mensualidad pendiente");
await coa.getByLabel("Importe (€)").fill("1.250,00");
await coa.getByRole("button", { name: "Apuntar cuota" }).click();
await coa.getByTestId("fee-row").filter({ hasText: "pendiente" }).waitFor();
await go(coa, "/coach/athletes");
await Promise.all([coa.waitForURL(/\/coach\/cuotas/), coa.getByTestId("fees-link").click()]);
if (!/25,50[\s\S]*1\.?250,00/.test(await coa.getByTestId("fees-summary").innerText())) fail(`resumen del mes: ${await coa.getByTestId("fees-summary").innerText()}`);
for (const scheme of ["light", "dark"] as const) {
  await coa.emulateMedia({ colorScheme: scheme });
  await check(`cuotas (${scheme})`);
}
await coa.emulateMedia({ colorScheme: "light" });
if (process.env.SHOTS_DIR) await coa.screenshot({ path: `${process.env.SHOTS_DIR}/cuotas.png`, fullPage: true });
await setLargeHc(coa, true);
await go(coa, "/coach/cuotas");
await check("cuotas (letra 130 + hc)");
await setLargeHc(coa, false);
await go(oth, "/coach/cuotas");
if (/Mensualidad|Vallas/.test(await oth.locator("main").innerText())) fail("otra entrenadora ve cuotas ajenas");
if ((await status(oth, `/api/coach/athletes/${fichaId}/fees`)) !== 404) fail("otra entrenadora lee las cuotas de la ficha");
await go(ath, "/coach/cuotas");
if (new URL(ath.url()).pathname.startsWith("/coach")) fail("una atleta se queda en /coach/cuotas");
log("E9: cuota, pagada, borrador → aceptar en Finanzas sin el alias y resumen del mes");

// 6. Archivar: sale de la lista activa, aparece en «Archivadas» y no en «Planificar varios»
await go(coa, `/coach/athletes/${fichaId}`);
await coa.getByTestId("ficha-data").locator("summary").click();
await coa.getByTestId("ficha-archive").click();
await coa.waitForTimeout(600);
await go(coa, "/coach/athletes");
if ((await coa.locator('ul[aria-label="Atletas"] [data-testid=athlete-row]').filter({ hasText: "Atleta Vallas" }).count()) !== 0) fail("la archivada sigue en la lista activa");
await coa.getByTestId("athletes-archived").locator("summary").click();
if (!(await coa.getByTestId("athletes-archived").getByText("Atleta Vallas").isVisible())) fail("la archivada no aparece en «Archivadas»");
await go(coa, "/coach/multi");
if (/Atleta Vallas/.test(await coa.locator("main").innerText())) fail("la archivada sigue asignable en «Planificar varios»");
log("archivar y reactivar");

// 7. E11 · RGPD de la ficha: descargar, limitar (art. 18), retención con plazo propio y borrar con el alias escrito
const openPrivacy = async () => {
  const d = coa.getByTestId("ficha-privacy");
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator("summary").click();
};
await go(coa, `/coach/athletes/${fichaId}`);
await openPrivacy();
for (const [id, need] of [["ficha-export-json", "Prensa E2E de piernas"], ["ficha-export-training", "Día A"], ["ficha-export-plan", "Remo E2E en máquina"]] as const) {
  const r = await text(coa, (await coa.getByTestId(id).getAttribute("href"))!);
  if (r.status !== 200 || !r.body.includes(need)) fail(`${id}: ${r.status}, falta «${need}»`);
  if (/Persona E2E/.test(r.body)) fail(`${id}: lleva el nombre de la cabecera del Word`);
  if ((await text(oth, (await coa.getByTestId(id).getAttribute("href"))!)).status !== 404) fail(`${id}: otra entrenadora no recibe 404`);
}
for (const v of await a11y(coa, "privacidad de la ficha", WCAG22)) fail(v);
const badPriv = await smallTargets(coa, "main", { includeInline: true });
if (badPriv.length) fail(`privacidad de la ficha: objetivos < 44 px: ${badPriv.join(", ")}`);
await coa.getByTestId("ficha-restrict").click();
await coa.getByTestId("ficha-restricted").waitFor();
if (await coa.getByTestId("ficha-now").count()) fail("ficha limitada: sigue enseñando «Ahora»");
await go(coa, `/coach/athletes/${fichaId}/plan`);
if (/Prensa E2E/.test(await coa.locator("main").innerText())) fail("ficha limitada: el plan sigue visible");
if ((await status(coa, `/api/training/sessions?athleteId=${fichaId}`, "POST", { date: "2030-01-07", type: "STRENGTH", status: "PLANNED" })) !== 403) fail("ficha limitada: se puede planificar");
if ((await status(coa, `/api/recovery?athleteId=${fichaId}`)) !== 403) fail("una ruta de salud acepta la ficha");
await go(coa, `/coach/athletes/${fichaId}`);
for (const v of await a11y(coa, "ficha limitada", WCAG22)) fail(v);
await coa.getByTestId("ficha-restrict").click();
await coa.getByTestId("ficha-restricted").waitFor({ state: "detached" });
log("E11: exportar JSON/CSV y limitar el tratamiento");

// retención: sin plazo no hay aviso; con plazo, avisa y no borra
execFileSync("psql", [process.env.DATABASE_URL!.split("?")[0], "-qc", `update "ManagedAthlete" set "archivedAt" = now() - interval '70 days' where "userId" = '${fichaId}'`]);
await go(coa, "/coach/athletes");
if (await coa.getByTestId("retention-due").count()) fail("avisa de retención sin plazo configurado");
await coa.getByTestId("retention-config").locator("summary").click();
await coa.getByLabel("Avisarme a los (meses)").fill("2");
await coa.getByRole("button", { name: "Guardar plazo" }).click();
await coa.getByTestId("retention-due").getByText("Atleta Vallas").waitFor();
for (const v of await a11y(coa, "aviso de retención", WCAG22)) fail(v);
if (await hScroll(coa)) fail("aviso de retención: scroll horizontal");
log("E11: aviso de retención con el plazo de la entrenadora");

// borrar: botón apagado hasta escribir el alias exacto; después no queda nada
await go(coa, `/coach/athletes/${fichaId}`);
await openPrivacy();
if (!(await coa.getByTestId("ficha-delete").isDisabled())) fail("«Borrar para siempre» activo sin confirmar");
await coa.getByTestId("ficha-delete-confirm").fill("atleta vallas");
if (!(await coa.getByTestId("ficha-delete").isDisabled())) fail("«Borrar para siempre» acepta un alias que no es el exacto");
await coa.getByTestId("ficha-delete-confirm").fill("Atleta Vallas");
await Promise.all([coa.waitForURL(/\/coach\/athletes$/), coa.getByTestId("ficha-delete").click()]);
if ((await (await coa.goto(B + `/coach/athletes/${fichaId}`))?.status()) !== 404) fail("la ficha borrada sigue abriéndose");
log("E11: borrar con confirmación escrita");

// 8. E10 · reclamar la ficha: aviso de lo que pierde la entrenadora, enlace de un uso, consentimientos aparte y cuenta con su histórico
await post(`/api/training/sessions?athleteId=${f2Id}`, { date: "2030-01-07", type: "MIXED", status: "PLANNED", durationSec: 3600, title: "Fuerza heredada E2E" });
await post(`/api/coach/athletes/${f2Id}/fees`, { concept: "Cuota E10", amount: "30", dueDate: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }) });
sql(`update "ManagedAthlete" set notes = 'NOTA-SECRETA-E2E' where "userId" = '${f2Id}'`);
await go(coa, `/coach/athletes/${f2Id}`);
await coa.getByTestId("ficha-claim").locator("summary").click();
if (!/tienes notas escritas/.test(await coa.getByTestId("ficha-claim").innerText())) fail("no avisa de que las notas se borran");
await coa.getByRole("button", { name: "Crear enlace para su cuenta" }).click();
await coa.getByTestId("claim-active").waitFor();
const claimUrl = new URL(await coa.getByTestId("claim-url").inputValue());
if (claimUrl.pathname !== "/reclamar" || claimUrl.search || !/^#[A-Za-z0-9_-]{43}$/.test(claimUrl.hash)) fail("el token no va solo en el fragmento");
const claimPath = claimUrl.pathname + claimUrl.hash;
await check("ficha con enlace para reclamar");
if ((await status(oth, `/api/coach/athletes/${f2Id}/claim`, "POST", { days: 7 })) !== 404) fail("otra entrenadora crea un enlace para la ficha");
await go(oth, claimPath);
if (!(await oth.getByTestId("claim-signed-in").isVisible())) fail("con sesión abierta no explica que el enlace crea una cuenta nueva");
const cla = await newPage();
await go(cla, claimPath);
await cla.getByTestId("claim-form").waitFor();
if (cla.url().includes("#")) fail("el token se queda en la barra de direcciones");
const claimText = await cla.locator("main").innerText();
if (/Atleta Dos|NOTA-SECRETA/.test(claimText)) fail("la página pública enseña el alias o las notas");
if (!/1 sesión/.test(await cla.getByTestId("claim-counts").innerText())) fail("no dice lo que hay en la ficha");
const box = (n: RegExp) => cla.getByRole("checkbox", { name: n });
for (const [n, on] of [[/^Sesiones/, true], [/^Recuperación/, false], [/^Nutrición/, false], [/^Puede planificar/, false]] as const) if ((await box(n).isChecked()) !== on) fail(`casilla ${n}: se esperaba ${on}`);
await box(/^Recuperación/).check();
const checkClaim = async (w: string) => {
  for (const v of await a11y(cla, w, WCAG22)) fail(v);
  if (await hScroll(cla)) fail(`${w}: scroll horizontal`);
  const bad = await smallTargets(cla, "main", { includeInline: false });
  if (bad.length) fail(`${w}: objetivos < 44 px: ${bad.join(", ")}`);
  if ((await filledActions(cla)) > 1) fail(`${w}: más de una acción rellena`);
};
for (const scheme of ["light", "dark"] as const) {
  await cla.emulateMedia({ colorScheme: scheme });
  await checkClaim(`reclamar (${scheme})`);
}
await cla.emulateMedia({ colorScheme: "light" });
await cla.evaluate(() => document.documentElement.classList.add("hc"));
await checkClaim("reclamar (hc)");
await cla.evaluate(() => document.documentElement.classList.remove("hc"));
if (process.env.SHOTS_DIR) await cla.screenshot({ path: `${process.env.SHOTS_DIR}/reclamar.png`, fullPage: true });
await cla.getByRole("radio", { name: /^Borrarlo todo/ }).check();
if (!(await cla.getByRole("button", { name: "Borrar el histórico y crear mi cuenta" }).isVisible())) fail("el botón no dice que borra el histórico");
await cla.getByRole("radio", { name: /^Quedármelo/ }).check();
await cla.fill("#name", "Persona Dos");
await cla.fill("#email", mail("dos"));
await cla.fill("#password", "contraseña-larga-1");
await cla.fill("#birthDate", `${new Date().getFullYear() - 12}-01-01`);
await box(/^Acepto las/).check();
const create = cla.getByRole("button", { name: "Crear mi cuenta" });
await create.click();
await cla.waitForTimeout(500);
if (sql(`select count(*) from "User" where email = '${mail("dos")}'`) !== "0") fail("crea la cuenta sin el consentimiento aparte de recuperación");
await cla.getByTestId("recoveryConsent").check();
await create.click();
await cla.getByTestId("claim-error").getByText(/14 años/).waitFor();
if ((await cla.inputValue("#email")) !== mail("dos")) fail("el error vacía el formulario");
await cla.fill("#birthDate", "2005-05-05");
await Promise.all([cla.waitForURL(/\/settings\?welcome=1/), create.click()]);
if (sql(`select count(*) from "User" where id = '${f2Id}' and "managedById" is null and email = '${mail("dos")}'`) !== "1") fail("la ficha no ha pasado a ser la cuenta");
if (!/Fuerza heredada E2E/.test((await text(cla, "/api/account/export")).body)) fail("la atleta no hereda su histórico");
if (/NOTA-SECRETA/.test((await text(cla, "/api/account/export")).body)) fail("la atleta recibe las notas de la ficha");
if ((await status(coa, `/api/recovery?athleteId=${f2Id}`)) !== 200) fail("con consentimiento, la entrenadora no ve la recuperación");
if ((await status(coa, `/api/coach/athletes/${f2Id}/nutrition`)) !== 403) fail("sin marcarla, la entrenadora ve la nutrición");
if ((await (await coa.goto(B + `/coach/athletes/${f2Id}`))?.status()) !== 404) fail("la ficha reclamada sigue abriéndose como ficha");
await go(coa, "/coach/athletes");
if (!/Persona Dos/.test(await coa.locator("main").innerText())) fail("la atleta con cuenta no sale en la cartera");
await go(coa, "/coach/cuotas");
if (!/Atleta Dos/.test(await coa.locator("main").innerText())) fail("la entrenadora pierde la cuota de la ficha reclamada");
const used = await newPage();
await go(used, claimPath);
await used.getByTestId("claim-invalid").waitFor();
for (const v of await a11y(used, "enlace gastado", WCAG22)) fail(v);
log("E10: enlace de un uso, edad mínima, salud con consentimiento aparte, histórico heredado y cuotas conservadas");

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("OK entrenadora");
