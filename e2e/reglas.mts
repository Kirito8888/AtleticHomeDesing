// AT1b · «Mis reglas» a 390 px: crear una regla, desactivarla, exportar, borrar y reimportar el JSON → la misma regla;
// otra versión / clave desconocida / rango imposible se rechazan con mensaje claro; otra cuenta → 404; aviso único en «Hoy»;
// axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:reglas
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 150;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("regme");
const other = mkUser("regoth");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, acceptDownloads: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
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
const myId = uid(me.email);
const row = () => psql(`select kind||'|'||enabled||'|'||params::text||'|'||coalesce(message,'') from "AthleteRule" where "userId"='${myId}' and key='gap'`);

// Cuenta anterior a v3.7 → aviso único en «Hoy»
psql(`update "User" set "createdAt"='2026-06-01' where id='${myId}'`);
psql(`update "User" set "onboardedAt"=now() where id='${myId}'`);
const p = await mk(me);
await p.goto(B + "/", { waitUntil: "load" });
need(await p.getByTestId("rules-notice").waitFor({ timeout: 8000 }).then(() => true, () => false), "falta el aviso «Tus avisos ahora son reglas»");

// 1) Crear una regla desde el catálogo (vacía) y activarla
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
await p.waitForTimeout(600);
await p.selectOption("#add-kind", "throw-gap");
await p.getByRole("button", { name: "Añadir regla" }).click();
need((await p.locator("#rp-hours").inputValue()) === "", "el campo debe nacer vacío (sin valor por defecto)");
await p.fill("#rule-key", "gap");
await p.getByRole("button", { name: "Guardar regla" }).click(); // vacío → no guarda
await p.waitForTimeout(500);
need(psql(`select count(*) from "AthleteRule" where "userId"='${myId}'`) === "0", "guardó una regla con campos vacíos");
await p.fill("#rp-hours", "9999");
await p.getByRole("button", { name: "Guardar regla" }).click();
await p.waitForTimeout(500);
need(psql(`select count(*) from "AthleteRule" where "userId"='${myId}'`) === "0", "guardó un rango imposible");
await p.fill("#rp-hours", "20");
await p.fill("#rule-msg", "Mensaje sintético");
await p.getByRole("button", { name: "Guardar regla" }).click();
await p.waitForTimeout(1200);
const original = row();
need(original === 'throw-gap|false|{"hours": 20}|Mensaje sintético', `regla creada: ${original}`);
await p.getByRole("switch", { name: "Activar la regla gap" }).click();
await p.waitForTimeout(900);
need(row().includes("|true|"), "no se activó");
log("regla creada, vacía al inicio, rangos validados y activada");

// 2) Desactivar
await p.getByRole("switch", { name: "Activar la regla gap" }).click();
await p.waitForTimeout(900);
need(row() === original, `tras desactivar: ${row()}`);

// 3) Exportar
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("link", { name: "Exportar reglas (JSON)" }).click()]);
const path = `/tmp/atlenza-reglas-${stamp}.json`;
await dl.saveAs(path);
const file = JSON.parse(readFileSync(path, "utf8"));
need(file.format === "atlenza-rules" && file.version === 1 && file.rules.length === 1 && typeof file.notice === "string", "formato de exportación");
log("exportado");

// 4) Borrar
await p.getByRole("button", { name: "Borrar la regla gap" }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Borrar" }).click();
await p.waitForTimeout(1000);
need(psql(`select count(*) from "AthleteRule" where "userId"='${myId}'`) === "0", "no se borró");

// 5) Reimportar → vista previa «1 nuevas» → Aceptar → igual
await p.setInputFiles("#rules-file", path);
await p.waitForTimeout(900);
need((await p.getByTestId("import-preview").innerText()).includes("1 nuevas"), "vista previa sin «1 nuevas»");
await p.getByRole("button", { name: "Aceptar" }).click();
await p.waitForTimeout(1200);
need(row() === original, `tras reimportar: ${row()}`);
log("reimportada igual");

// 6) Reimportar de nuevo → sin cambios (Aceptar desactivado)
await p.setInputFiles("#rules-file", path);
await p.waitForTimeout(900);
need((await p.getByTestId("import-preview").innerText()).includes("1 sin cambios"), "segunda importación debería ser «sin cambios»");
await p.getByRole("button", { name: "Cancelar" }).last().click();

// 7) Rechazos con mensaje claro
const bad = async (name: string, data: unknown, expect: RegExp) => {
  const f = `/tmp/atlenza-reglas-${name}-${stamp}.json`;
  writeFileSync(f, JSON.stringify(data));
  await p.setInputFiles("#rules-file", f);
  await p.waitForTimeout(900);
  const txt = (await p.getByRole("alert").first().innerText().catch(() => "")) + (await p.getByTestId("import-preview").innerText().catch(() => ""));
  need(expect.test(txt), `${name}: «${txt}»`);
};
await bad("version", { ...file, version: 2 }, /Versión del fichero no admitida: 2/);
await bad("clave", { ...file, extra: 1 }, /Clave desconocida en el fichero: extra/);
await bad("rango", { ...file, rules: [{ ...file.rules[0], key: "z", params: { hours: 9999 } }] }, /1 inválidas/);
await bad("param", { ...file, rules: [{ ...file.rules[0], key: "z", params: { hours: 5, otro: 1 } }] }, /Parámetro desconocido: otro/);
need(row() === original && psql(`select count(*) from "AthleteRule" where "userId"='${myId}'`) === "1", "un rechazo cambió datos");
log("otra versión, clave desconocida, rango imposible y parámetro desconocido rechazados");

// 8) Aviso único en «Hoy»
await p.goto(B + "/", { waitUntil: "load" });
await p.getByRole("button", { name: "Entendido" }).click();
await p.waitForTimeout(1200);
await p.reload({ waitUntil: "load" });
need((await p.getByTestId("rules-notice").count()) === 0, "el aviso vuelve tras «Entendido»");

// 9) Otra cuenta → 404 y la regla intacta
const o = await mk(other);
need((await o.request.patch(B + "/api/settings/rules/gap", { data: { enabled: true } })).status() === 404, "PATCH ajeno debería dar 404");
need((await o.request.delete(B + "/api/settings/rules/gap")).status() === 404, "DELETE ajeno debería dar 404");
need(((await (await o.request.get(B + "/api/settings/rules")).json()) as unknown[]).length === 0, "otra cuenta ve reglas ajenas");
need(row() === original, "la regla ajena cambió");
log("otra cuenta: 404");

// 10) axe, 44 px y sin desbordes
const check = async (page: Page, tag: string) => {
  await page.goto(B + "/settings/reglas", { waitUntil: "load" });
  await page.waitForTimeout(800);
  errors.push(...(await a11y(page, `/settings/reglas (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px (${tag}): ${small.join(", ")}`);
};
await check(p, "claro");
await p.getByRole("button", { name: "Editar" }).click();
errors.push(...(await a11y(p, "/settings/reglas editor (claro)", WCAG22)));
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
console.log("OK reglas");
