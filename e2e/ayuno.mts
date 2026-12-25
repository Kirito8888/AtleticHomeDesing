// NC7 · «Recurrentes» y «Ayuno» a 390 px: el borrador recurrente sale en el diario y NO cuenta hasta «Anotar» (ni «Hoy no»),
// reglas de ciertos días y cada N días, aislamiento entre cuentas; ayuno (aviso fijo, empezar, editar, parar, programar y estado
// en «Hoy»), no se ofrece a menores ni sin fecha de nacimiento (403 en la API); axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:ayuno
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
let ip = 180;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("ayuno");
const other = mkUser("ayunob");
const kid = mkUser("ayunom");
const anon = mkUser("ayunon");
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
const rid = () => `nc7${Math.random().toString(36).slice(2, 12)}`;
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dayAdd = (n: number) => new Date(Date.parse(`${madridToday}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const wdOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const profile = (userId: string, birth: string | null) =>
  psql(`insert into "AthleteProfile" (id, "userId", "birthDate", "updatedAt") values ('${rid()}', '${userId}', ${birth ? `'${birth}'` : "null"}, now()) on conflict ("userId") do update set "birthDate" = excluded."birthDate"`);
profile(mine, "1990-05-05");
profile(uid(other.email), "1990-05-05");
profile(uid(kid.email), `${Number(madridToday.slice(0, 4)) - 15}-05-05`);
profile(uid(anon.email), null); // sin fecha de nacimiento

// Comida favorita de 150 kcal
const tpl = rid();
psql(`insert into "MealTemplate" (id, "userId", name, "mealType") values ('${tpl}', '${mine}', 'Tostada${stamp}', 'BREAKFAST')`);
psql(`insert into "MealTemplateItem" (id, "templateId", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG") values ('${rid()}', '${tpl}', 'Tostada', 60, 150, 5, 28, 1)`);

const p = await mk(me);
const json = async (pg: Page, path: string) => (await pg.request.get(B + path)).json();
const post = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
const kcalToday = async () => Math.round((await json(p, `/api/nutrition/day-view?date=${madridToday}`)).day.totals.kcal);
const base = { mealType: "BREAKFAST", weekdays: [] as number[], startDate: madridToday };

// 1) Recurrente diario: borrador visible, no cuenta; «Anotar» suma 150 una sola vez
const r1 = await post(p, "/api/nutrition/recurring", { kind: "MEAL", mealTemplateId: tpl, repeat: "DAILY", ...base });
need(r1.status() === 201, `crear recurrente diario: ${r1.status()}`);
const rule1 = (await r1.json()).id as string;
// ciertos días: cualquier día MENOS hoy; cada 2 días desde hoy: hoy sí, mañana no
const rW = await post(p, "/api/nutrition/recurring", { kind: "MEAL", mealTemplateId: tpl, repeat: "WEEKDAYS", ...base, weekdays: [(wdOf(madridToday) + 1) % 7] });
const rN = await post(p, "/api/nutrition/recurring", { kind: "MEAL", mealTemplateId: tpl, repeat: "EVERY_N", everyN: 2, ...base });
need(rW.status() === 201 && rN.status() === 201, "crear reglas de días y cada N");
await p.goto(B + "/nutrition", { waitUntil: "load" });
await p.waitForTimeout(800);
const drafts = p.getByTestId("recurring-draft");
need((await drafts.count()) === 2, `borradores hoy: ${await drafts.count()} (se esperaban 2: diario y cada 2 días)`);
need(/no cuentan/.test(await p.getByTestId("recurring-drafts").innerText()), "falta el aviso «no cuentan hasta que los anotes»");
need((await kcalToday()) === 0, "el borrador cuenta en el total antes de anotarlo");
await drafts.first().getByRole("button", { name: "Anotar" }).click();
await p.waitForTimeout(1200);
need((await drafts.count()) === 1, "tras «Anotar» el borrador debería desaparecer");
need((await kcalToday()) === 150, `tras «Anotar»: ${await kcalToday()} kcal (se esperaban 150)`);
await drafts.first().getByRole("button", { name: "Hoy no" }).click();
await p.waitForTimeout(1200);
need((await drafts.count()) === 0 && (await kcalToday()) === 150, "«Hoy no» no debe escribir nada ni dejar el borrador");
// idempotencia por API: reanotar no duplica
const again = await post(p, `/api/nutrition/recurring/${rule1}/resolve`, { date: madridToday, action: "log" });
need((await again.json()).already === true && (await kcalToday()) === 150, "reanotar duplicó la toma");
// mañana: diario sí; ciertos días sí (es justo ese día); cada 2 días no
const tom = (await json(p, `/api/nutrition/day-view?date=${dayAdd(1)}`)).drafts.length;
need(tom === 2, `borradores de mañana: ${tom} (diario + ciertos días)`);
log("recurrentes: borrador que no cuenta, Anotar, Hoy no, ciertos días y cada N días");

// 2) Otra cuenta no ve ni toca las reglas
const o = await mk(other);
need(((await json(o, "/api/nutrition/recurring")) as unknown[]).length === 0, "otra cuenta ve reglas ajenas");
need((await post(o, `/api/nutrition/recurring/${rule1}`, { active: false }, "patch")).status() === 404, "otra cuenta pudo tocar una regla ajena");
need((await post(o, `/api/nutrition/recurring/${rule1}/resolve`, { date: madridToday, action: "log" })).status() === 404, "otra cuenta pudo anotar una regla ajena");
need((await post(o, "/api/nutrition/recurring", { kind: "MEAL", mealTemplateId: tpl, repeat: "DAILY", ...base })).status() === 404, "otra cuenta usó una favorita ajena");
log("aislamiento de recurrentes");

// 3) Ayuno: aviso fijo, empezar, «Hoy», editar y parar
await p.goto(B + "/nutrition/ayuno", { waitUntil: "load" });
need(/no es para todo el mundo/.test(await p.getByTestId("fasting-notice").innerText()), "falta el aviso de seguridad fijo");
await p.goto(B + "/nutrition", { waitUntil: "load" });
await p.getByText("Cocina y herramientas").click();
need((await p.getByRole("link", { name: "Ayuno" }).count()) === 1, "a una adulta se le ofrece el enlace de ayuno");
await p.goto(B + "/nutrition/ayuno", { waitUntil: "load" });
await p.getByTestId("fasting-start").click();
await p.waitForSelector('[data-testid="fasting-active"]');
await p.goto(B + "/", { waitUntil: "load" });
need(await p.getByTestId("today-fasting").waitFor({ timeout: 8000 }).then(() => true, () => false), "«Hoy» no enseña el ayuno activo");
await p.goto(B + "/nutrition/ayuno", { waitUntil: "load" });
const f0 = (await json(p, "/api/nutrition/fasting")).fasts[0];
need(Boolean(f0) && f0.endAt === null, "el ayuno activo no figura en el historial");
need((await post(p, "/api/nutrition/fasting", { targetMinutes: 600 })).status() === 409, "dos ayunos a la vez");
// editar: inicio 2 h antes (en hora de Madrid, sin zona)
const startEdit = new Date(Date.parse(f0.startAt) - 2 * 3_600_000);
const wall = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(startEdit).replace(" ", "T");
const ed = await post(p, `/api/nutrition/fasting/${f0.id}`, { startAt: wall }, "patch");
need(ed.status() === 200 && Math.abs(Date.parse((await ed.json()).startAt) - startEdit.getTime()) < 60_000, `editar inicio con hora de Madrid: ${ed.status()}`);
need((await post(p, `/api/nutrition/fasting/${f0.id}`, { startAt: new Date(Date.now() + 3_600_000).toISOString() }, "patch")).status() === 400, "inicio en el futuro aceptado");
await p.reload({ waitUntil: "load" });
await p.getByTestId("fasting-stop").click();
await p.waitForSelector('[data-testid="fasting-start"]');
need(((await json(p, "/api/nutrition/fasting")).fasts[0].endAt) !== null, "parar no cerró el ayuno");
log("ayuno: aviso fijo, empezar, Hoy, editar con hora de Madrid, solapes y parar");

// 4) Horario: «Hoy» lo ofrece sin arrancar nada
await post(p, `/api/nutrition/fasting/${f0.id}`, {}, "delete");
const sch = await post(p, "/api/nutrition/fasting/schedule", { weekdays: [0, 1, 2, 3, 4, 5, 6], startTime: "23:59", targetMinutes: 600, active: true }, "put");
need(sch.status() === 200, `guardar horario: ${sch.status()}`);
await p.goto(B + "/", { waitUntil: "load" });
need(/Ayuno previsto/.test(await p.getByTestId("today-fasting").innerText()), "«Hoy» no ofrece el ayuno programado");
need(((await json(p, "/api/nutrition/fasting")).fasts as unknown[]).length === 0, "el horario arrancó un ayuno por sí solo");
log("horario previsto en «Hoy» sin arrancar solo");

// 5) Menores y sin fecha de nacimiento: ni oferta ni API
for (const [name, u] of [["menor", kid], ["sin fecha", anon]] as const) {
  const k = await mk(u);
  await k.goto(B + "/nutrition/ayuno", { waitUntil: "load" });
  need(await k.getByTestId("fasting-unavailable").isVisible(), `${name}: la página debería decir que no está disponible`);
  need((await k.getByTestId("fasting-start").count()) === 0, `${name}: se ofrece empezar un ayuno`);
  need((await post(k, "/api/nutrition/fasting", { targetMinutes: 960 })).status() === 403, `${name}: la API debería dar 403`);
  need((await post(k, "/api/nutrition/fasting/schedule", { weekdays: [1], startTime: "20:00", targetMinutes: 960, active: true }, "put")).status() === 403, `${name}: el horario debería dar 403`);
  await k.goto(B + "/nutrition", { waitUntil: "load" });
  await k.getByText("Cocina y herramientas").click();
  need((await k.getByRole("link", { name: "Ayuno" }).count()) === 0, `${name}: el enlace de ayuno no debería salir`);
  need((await k.getByTestId("today-fasting").count()) === 0, `${name}: «Hoy» no debería mostrar ayuno`);
  await k.context().close();
}
log("menores y sin fecha de nacimiento: sin ayuno");

// 6) axe, 44 px y sin desbordes en claro, oscuro y .hc
const pages = ["/nutrition", "/nutrition/recurrentes", "/nutrition/ayuno"];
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
await post(p, "/api/nutrition/recurring", { kind: "MEAL", mealTemplateId: tpl, repeat: "DAILY", ...base }); // deja borradores a la vista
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
console.log("OK ayuno");
