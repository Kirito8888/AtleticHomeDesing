// E2E de v3.23 (finanzas) a 390 px:
// 1) meta de ahorro: cuota mensual, apuntar y retirar sin tocar las cuentas · 2) importar un extracto propone la suscripción
// que se repite; no se crea hasta aceptarla y no vuelve a proponerse · 3) saldo previsto con suscripción, viaje y meta, y
// patrimonio mes a mes · 4) gastos compartidos: partes iguales, a medida, quién debe a quién y pago · 5) otra cuenta no ve
// nada · 6) axe, 44 px y sin desbordes.
//   BASE_URL=http://localhost:3000 npm run e2e:finanzas
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, hScroll, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const stamp = Date.now();
let ip = 230;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("finme");
const other = mkUser("finoth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  p.on("response", (r) => void (r.status() >= 500 && errors.push(`HTTP ${r.status()} ${r.url()}`)));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const check = async (page: Page, where: string) => {
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await hScroll(page)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
};
/** Abre todos los pliegues: lo plegado también tiene que cumplir. */
const unfold = (page: Page) => page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("main details").forEach((d) => (d.open = true)));
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/finanzas-${n}.png`, fullPage: true });
/** «Hoy» de Madrid más n días. */
const madrid = (offset = 0) => {
  const d = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const eur = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const text = async (page: Page, sel = "main") => eur(await page.locator(sel).innerText());

const uid = (u: { email: string }) => psql(`select id from "User" where email='${u.email}'`);
const myId = uid(me);
const p = await mk(me);
const post = async (url: string, body: unknown) => {
  const r = await p.request.post(B + url, { data: body, headers: { origin: B } });
  if (!r.ok()) throw new Error(`${url} → ${r.status()} ${await r.text()}`);
  return r.json();
};
await post("/api/finance/accounts", { name: "Banco", type: "ASSET", openingBalanceCents: 100_000 });
const postings = () => Number(psql(`select count(*) from "Posting" p join "FinancialAccount" a on a.id=p."accountId" where a."userId"='${myId}'`));
const before = postings();

// 1 · Meta de ahorro: 600 € en el mes de dentro de 3 → 4 cuotas (este mes y el de la fecha incluidos)
const due = (() => {
  const d = new Date(`${madrid().slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 3);
  return `${d.toISOString().slice(0, 7)}-28`;
})();
await p.goto(B + "/finance", { waitUntil: "networkidle" });
await p.getByText("Más de Finanzas").click();
await check(p, "/finance (más, abierto)");
await p.getByRole("link", { name: "Metas de ahorro" }).click();
await p.waitForURL("**/finance/savings");
await p.getByLabel("Para qué ahorras").fill("Jabalina");
await p.getByLabel("Cuánto (€)").fill("600");
await p.getByLabel("Para cuándo").fill(due);
await p.getByLabel("Ya tengo ahorrado").fill("200");
await p.getByRole("button", { name: "Crear meta" }).click();
const goal = p.getByRole("region", { name: "Meta Jabalina" });
await goal.waitFor();
// Los 200 € se apuntan hoy: cuentan como lo aportado este mes (600 / 4 = 150)
need(/Cuota de este mes, hecha \(150,00 €\)\. Faltan 400,00 €/.test(eur(await goal.innerText())), `cuota: ${eur(await goal.innerText())}`);
await goal.getByText("Apuntes y cambios").click();
await goal.getByLabel("Importe (€)").fill("100");
await goal.getByRole("button", { name: "Retirar ese importe" }).click();
await goal.getByText(/Este mes te faltan 50,00/).waitFor();
await goal.getByRole("button", { name: "Apuntar", exact: true }).click(); // propone lo que falta
await goal.getByText(/Cuota de este mes, hecha/).waitFor();
need(/150,00 € de 600,00 €/.test(eur(await goal.innerText())), `ahorrado: ${eur(await goal.innerText())}`);
need(postings() === before, "una aportación ha tocado las cuentas");
await unfold(p);
await check(p, "/finance/savings");
await shot(p, "metas");
log("1 · meta con cuota mensual; apuntar y retirar no mueve dinero");

// 2 · Extracto con un pago que se repite
const [m2, m1, m0] = [-65, -35, -5].map(madrid);
const csv = ["Fecha;Concepto;Importe", `${m2};RECIBO STREAMING PLUS 001;-12,99`, `${m1};RECIBO STREAMING PLUS 002;-12,99`, `${m0};RECIBO STREAMING PLUS 003;-12,99`, `${m0};COMPRA TARJ. SUPERMERCADO;-40,00`].join("\n");
await p.goto(B + "/finance", { waitUntil: "networkidle" });
await p.getByText("Más de Finanzas").click();
await p.getByRole("button", { name: "Importar" }).click();
await p.getByLabel(/^Extracto/).setInputFiles({ name: "extracto.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
await p.getByRole("button", { name: /Vista previa|Comprobar|Revisar/ }).first().click();
await p.getByRole("button", { name: /^Importar \d|^Importar 4|Importar movimientos/ }).click();
await p.getByRole("button", { name: "Revisar" }).click();
await p.waitForURL("**/finance/more#suscripciones");
const subs = () => psql(`select name||'|'||"amountCents"||'|'||interval||'|'||"autoPost" from "Subscription" where "userId"='${myId}'`);
need(subs() === "", `se creó sin aceptar: ${subs()}`);
const box = p.getByRole("region", { name: "Posibles suscripciones" });
await box.getByText("Streaming Plus").click();
need(!/Supermercado/i.test(await box.innerText()), "propone una compra suelta");
await box.getByLabel("Nombre").fill("Series");
await check(p, "/finance/more (propuesta)");
await shot(p, "propuesta");
await box.getByRole("button", { name: "Añadir" }).click();
await box.waitFor({ state: "detached" });
need(subs() === "Series|1299|MONTHLY|false", `suscripción: ${subs()}`);
await p.reload({ waitUntil: "networkidle" });
need((await p.getByRole("region", { name: "Posibles suscripciones" }).count()) === 0, "la aceptada se vuelve a proponer");
log("2 · el extracto propone la suscripción; se crea solo al aceptarla y no se repite");

// 3 · Saldo previsto y patrimonio
await post("/api/finance/trips", { name: "León", startsOn: madrid(40), budget: { transport: 20_000 }, reimbursableCents: 5_000 });
await p.goto(B + "/finance/forecast", { waitUntil: "networkidle" });
const points = p.getByRole("list", { name: "Saldo previsto a 30, 60 y 90 días" });
// 1.000 − 78,97 del extracto = 921,03; cobros en ~25, ~55 y ~85 días; viaje a los 40
const seen = eur(await points.innerText());
need(/908,04 €/.test(seen) && /695,05 €/.test(seen) && /682,06 €/.test(seen), `previsión: ${seen}`);
need(/sin tocar tus metas/.test(seen), "no descuenta las metas");
const page3 = await text(p);
need(/no se cuentan tus ingresos/.test(page3) && /te deben 50,00 €/.test(page3), `avisos de la previsión: ${page3}`);
need(/921,03 €/.test(eur(await p.getByText("Patrimonio mes a mes").locator("xpath=ancestor::*[@data-slot='card']").innerText())), "patrimonio de hoy");
await p.locator("figure svg").first().waitFor();
await unfold(p);
await check(p, "/finance/forecast");
await shot(p, "prevision");
log("3 · saldo previsto a 30, 60 y 90 días y patrimonio");

// 4 · Gastos compartidos
const movements = postings();
await p.goto(B + "/finance/shared", { waitUntil: "networkidle" });
await p.getByLabel("Grupo", { exact: true }).fill("Piso");
await p.getByLabel("Con quién").fill("Ana, Luis");
await p.getByRole("button", { name: "Crear grupo" }).click();
const g = p.getByRole("region", { name: "Grupo Piso" });
await g.getByText("Apuntar un gasto").click();
await g.getByLabel("Qué", { exact: true }).fill("Cena");
await g.getByLabel("Importe (€)").fill("90");
await g.getByRole("button", { name: "Apuntar gasto" }).click();
await g.getByText(/Ana te debe/).waitFor();
need((eur(await g.innerText()).match(/te debe 30,00 €/g) ?? []).length === 2, `reparto: ${eur(await g.innerText())}`);
await g.getByLabel("Qué", { exact: true }).fill("Luz");
await g.getByLabel("Importe (€)").fill("50");
await g.getByLabel("Pagó").selectOption({ label: "Ana" });
await g.getByText("Otra fecha o reparto a medida").click();
await g.getByRole("button", { name: "Repartir a medida" }).click();
await g.getByLabel("Yo", { exact: true }).fill("40");
await g.getByLabel("Ana", { exact: true }).fill("5");
await g.getByRole("button", { name: "Apuntar gasto" }).click();
await p.getByText(/El reparto suma/).waitFor();
await g.getByLabel("Ana", { exact: true }).fill("10");
await g.getByRole("button", { name: "Apuntar gasto" }).click();
// Yo: +60 −40 = +20 · Ana: −30 +40 = +10 · Luis: −30
await g.getByText(/Luis debe a Ana/).waitFor();
await unfold(p);
await check(p, "/finance/shared");
await shot(p, "compartidos");
await g.getByRole("button", { name: /Ya está pagado: Luis te debe/ }).click();
await p.getByRole("button", { name: "Apuntar", exact: true }).click();
await g.getByText(/Luis te debe/).waitFor({ state: "detached" });
need(/Luis debe a Ana 10,00 €/.test(eur(await g.innerText())), `tras pagar: ${eur(await g.innerText())}`);
need(postings() === movements, "un gasto compartido ha tocado las cuentas");
log("4 · gastos compartidos: partes iguales, a medida y pago, sin tocar las cuentas");

// 5 · Otra cuenta, en oscuro
const q = await mk(other, "dark");
for (const [path, secret] of [["/finance/savings", "Jabalina"], ["/finance/shared", "Piso"], ["/finance/forecast", "León"]]) {
  await q.goto(B + path, { waitUntil: "networkidle" });
  need(!(await text(q)).includes(secret), `la otra cuenta ve ${secret}`);
  await check(q, `${path} (otra cuenta, oscuro)`);
}
const [goalId, groupId] = [psql(`select id from "SavingsGoal" where "userId"='${myId}'`), psql(`select id from "SplitGroup" where "userId"='${myId}'`)];
for (const url of [`/api/finance/savings/${goalId}`, `/api/finance/shared/${groupId}`]) {
  const res = await q.request.delete(B + url, { headers: { origin: B } });
  need(res.status() === 404, `${url} ajeno: ${res.status()}`);
}
await p.emulateMedia({ colorScheme: "dark" });
for (const path of ["/finance/savings", "/finance/shared", "/finance/forecast", "/finance/more"]) {
  await p.goto(B + path, { waitUntil: "networkidle" });
  errors.push(...(await a11y(p, `${path} (oscuro)`, WCAG22)));
}
log("5 · otra cuenta no ve ni borra nada");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
log("6 · axe, 44 px y sin desbordes");
