// NC9 · «Biometría propia» a 390 px: marcadores (número, sí/no, escala 0–10) y un registro por día desde la interfaz; cifrado en la BD
// (ni nombre ni valor en claro); validación del servidor; otra cuenta y entrenadora vinculada con todos los ámbitos no ven nada;
// panel en Gráficos con su tabla; exportación solo con sensitive=1; axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:biometria
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 120;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("bio");
const other = mkUser("biob");
const coach = mkUser("bioc", "COACH");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const mine = uid(me.email);
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dayAdd = (n: number) => new Date(Date.parse(`${madridToday}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const NAME_NUM = `Glucosa secreta ${stamp}`;
const NAME_BOOL = `Ayuno percibido ${stamp}`;
const NAME_SCALE = `Dolor de rodilla ${stamp}`;

const p = await mk(me);
const json = async (pg: Page, path: string) => (await pg.request.get(B + path)).json();
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
// Un solo envío de la página por marcador (evita depender del refresco): se espera a que el servidor lo tenga
const list = async (pg: Page) => (await json(pg, "/api/health/biomarkers?desde=2000-01-01&hasta=2999-12-31")).biomarkers as { id: string; name: string; kind: string; points: { date: string; value: unknown }[] }[];

// 1) Alta desde la interfaz (3 tipos) y registro de hoy
await p.goto(B + "/nutrition/biometria", { waitUntil: "load" });
await p.waitForTimeout(1000);
need(/no lo ve la IA/.test(await p.locator("main").innerText()), "falta el aviso de cifrado y de que no lo ve la IA");
const create = async (name: string, kind: string, unit = "") => {
  await p.fill("#bio-name", name);
  await p.selectOption("#bio-kind", kind);
  if (unit) await p.fill("#bio-unit", unit);
  await p.getByRole("button", { name: "Crear marcador" }).click();
  await p.waitForSelector(`text=${name}`);
};
await create(NAME_NUM, "number", "mg/dl");
await create(NAME_BOOL, "bool");
await create(NAME_SCALE, "scale");
const defs = await list(p);
need(defs.length === 3, `marcadores creados: ${defs.length}`);
const idOf = (n: string) => defs.find((d) => d.name === n)!.id;
const card = (n: string) => p.getByTestId(`bio-${idOf(n)}`);
await card(NAME_NUM).getByLabel(/Valor/).fill("93,5");
await card(NAME_NUM).getByRole("button", { name: "Guardar" }).click();
await p.waitForTimeout(900);
await card(NAME_BOOL).getByRole("button", { name: "Sí", exact: true }).click();
await p.waitForTimeout(900);
await card(NAME_SCALE).getByRole("button", { name: "7", exact: true }).click();
await p.waitForTimeout(900);
let after = await list(p);
need(after.find((d) => d.name === NAME_NUM)!.points[0]?.value === 93.5, "valor numérico no guardado (coma decimal)");
need(after.find((d) => d.name === NAME_BOOL)!.points[0]?.value === true, "sí/no no guardado");
need(after.find((d) => d.name === NAME_SCALE)!.points[0]?.value === 7, "escala no guardada");
// volver a anotar el mismo día sustituye
await card(NAME_SCALE).getByRole("button", { name: "9", exact: true }).click();
await p.waitForTimeout(900);
after = await list(p);
need(after.find((d) => d.name === NAME_SCALE)!.points.length === 1 && after.find((d) => d.name === NAME_SCALE)!.points[0].value === 9, "el mismo día debe sustituir");
log("alta de 3 marcadores y registro por día desde la interfaz");

// 2) Cifrado en BD y validación del servidor
const raw = psql(`select string_agg(data, '|') from (select data from "BiomarkerDef" where "userId"='${mine}' union all select data from "BiomarkerEntry" where "userId"='${mine}') t`);
need(raw.length > 0 && !/Glucosa|Ayuno|Dolor|mg\/dl|value|name/.test(raw), "hay texto en claro en BiomarkerDef/BiomarkerEntry");
need((await send(p, `/api/health/biomarkers/${idOf(NAME_SCALE)}/entries`, { date: dayAdd(-1), value: 11 }, "put")).status() === 400, "escala 11 aceptada");
need((await send(p, `/api/health/biomarkers/${idOf(NAME_BOOL)}/entries`, { date: dayAdd(-1), value: 1 }, "put")).status() === 400, "sí/no con un número aceptado");
need((await send(p, `/api/health/biomarkers/${idOf(NAME_NUM)}/entries`, { date: dayAdd(2), value: 1 }, "put")).status() === 400, "registro futuro aceptado");
need((await send(p, `/api/health/biomarkers/${idOf(NAME_SCALE)}`, { kind: "bool" }, "patch")).status() === 400, "cambiar el tipo debería rechazarse");
for (const [i, v] of [[1, 5], [2, 3]] as const) await send(p, `/api/health/biomarkers/${idOf(NAME_SCALE)}/entries`, { date: dayAdd(-i), value: v }, "put");
await send(p, `/api/health/biomarkers/${idOf(NAME_NUM)}/entries`, { date: dayAdd(-1), value: 95 }, "put");
log("cifrado en la BD y validación por tipo");

// 3) Otra cuenta y entrenadora con todos los ámbitos: nada
const o = await mk(other);
need((await list(o)).length === 0, "otra cuenta ve marcadores ajenos");
const target = idOf(NAME_NUM);
need((await send(o, `/api/health/biomarkers/${target}`, { name: "x" }, "patch")).status() === 404, "otra cuenta pudo editar");
need((await send(o, `/api/health/biomarkers/${target}/entries`, { date: madridToday, value: 1 }, "put")).status() === 404, "otra cuenta pudo anotar");
need((await send(o, `/api/health/biomarkers/${target}/entries?date=${madridToday}`, {}, "delete")).status() === 404, "otra cuenta pudo borrar un registro");
need((await send(o, `/api/health/biomarkers/${target}`, {}, "delete")).status() === 404, "otra cuenta pudo borrar el marcador");
const coachId = uid(coach.email);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('bio${stamp}','${coachId}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
const c = await mk(coach);
const blob = [`/api/health/biomarkers?athleteId=${mine}`, `/api/recovery?athleteId=${mine}`, `/api/coach/athletes`, `/api/health/body-composition?athleteId=${mine}`]
  .map(async (u) => (await c.request.get(B + u)).text());
const texts = (await Promise.all(blob)).join("\n");
need(!new RegExp(`Glucosa secreta|Ayuno percibido|Dolor de rodilla|93[.,]5`).test(texts), "la entrenadora ve biometría de la atleta");
need((await list(c)).length === 0, "la entrenadora ve marcadores en su propia lista");
await c.context().close();
await o.context().close();
log("aislamiento: otra cuenta y entrenadora vinculada");

// 4) Gráficos (NC5): grupo y panel solo para la dueña, con tabla equivalente
await p.goto(B + "/nutrition/graficos", { waitUntil: "load" });
await p.waitForTimeout(800);
need(/Biometría propia \(cifrada\)/.test(await p.locator("main").innerText()), "el selector de gráficos no ofrece la biometría");
await send(p, "/api/settings/prefs", { chartSeries: [`bio:${idOf(NAME_SCALE)}`, `bio:${idOf(NAME_BOOL)}`], chartRange: "7" }, "patch");
await p.reload({ waitUntil: "load" });
await p.waitForTimeout(800);
const gtxt = await p.locator("main").innerText();
need(gtxt.includes(NAME_SCALE) && gtxt.includes(NAME_BOOL), "faltan los paneles de biometría en Gráficos");
need(/sí en 1 de 1 días con dato/.test(gtxt), `falta el resumen en texto del sí/no: ${gtxt.slice(0, 600).replace(/\n/g, " ")}`);
await send(p, "/api/settings/prefs", { chartSeries: [`bio:${idOf(NAME_SCALE)}`], chartRange: "7" }, "patch");
const od = await mk(other);
await od.goto(B + "/nutrition/graficos", { waitUntil: "load" });
need(!/Biometría propia/.test(await od.locator("main").innerText()), "otra cuenta ve el grupo de biometría");
await od.context().close();
log("gráficos: panel y tabla solo para la dueña");

// 5) Exportación: solo con sensitive=1
const exp = async (q: string) => (await p.request.get(B + `/api/account/export${q}`)).text();
const plain = await exp("?modules=recovery");
need(!/biomarkers|Glucosa secreta|Dolor de rodilla/.test(plain), "la exportación sin sensitive trae biometría");
const full = JSON.parse(await exp("?modules=recovery&sensitive=1"));
const bm = full.recovery?.biomarkers as { name: string; entries: unknown[] }[] | undefined;
need(Boolean(bm) && bm!.length === 3 && bm!.find((x) => x.name === NAME_SCALE)?.entries.length === 3, "con sensitive=1 faltan los marcadores");
need(Boolean(full.notice), "la exportación pierde el pie de autoría");
log("exportación: solo con sensitive=1");

// 6) Borrar registro y marcador desde la interfaz
await p.goto(B + "/nutrition/biometria", { waitUntil: "load" });
await p.waitForTimeout(800);
await card(NAME_BOOL).getByRole("button", { name: "Borrar", exact: true }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Borrar" }).click();
await p.waitForTimeout(1200);
need((await list(p)).length === 2, "borrar el marcador no funcionó");
log("borrar marcador");

// 7) axe, 44 px y sin desbordes en claro, oscuro y .hc
const pages = ["/nutrition/biometria", "/nutrition/graficos"];
const check = async (page: Page, tag: string) => {
  for (const path of pages) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => ((d as HTMLDetailsElement).open = true)));
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const bad = await smallTargets(page);
    need(!bad.length, `controles < 44 px ${path} (${tag}): ${bad.join(", ")}`);
  }
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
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
console.log("OK biometria");
