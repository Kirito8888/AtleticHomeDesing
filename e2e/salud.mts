// E2E v3.15 · Consentimiento de salud a 390 px: sin él no se guarda; se pide al guardar con la casilla sin marcar; «Ahora no» no pierde
// lo escrito; aceptar guarda en el mismo envío; retirarlo borra; opcional en la pantalla de condiciones; hoja para atletas sin cuenta.
//   BASE_URL=http://localhost:3000 npm run e2e:salud
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

import { chromium, type Page } from "playwright-core";

import { a11y, hScroll, setLargeHc, smallTargets, WCAG22 } from "./a11y.mjs";

mkdirSync(process.env.SHOTS_DIR ?? "e2e/screenshots", { recursive: true });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, m: string) => void (ok || errors.push(m));
const sql = (q: string) => execFileSync("psql", [process.env.DATABASE_URL!.split("?")[0], "-Atqc", q], { encoding: "utf8" }).trim();
const run = Date.now();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 60;
const page = async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  return p;
};
const go = async (p: Page, u: string) => {
  await p.goto(B + u, { waitUntil: "load" });
  await p.waitForTimeout(500);
};
const user = (k: string, terms: boolean) => {
  const email = `${k}-${run}@e2e.test`;
  const pw = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", k, "--role", "ATHLETE", ...(terms ? ["--accept-terms"] : [])], { encoding: "utf8" }).match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  return { email, pw, id: sql(`select id from "User" where email='${email}'`) };
};
const login = async (p: Page, u: { email: string; pw: string }) => {
  await go(p, "/login");
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
};
const rows = (id: string) => sql(`select count(*) from "RecoveryMetrics" where "userId"='${id}'`);
const granted = (id: string) => sql(`select coalesce((select granted::text from "Consent" where "userId"='${id}' and purpose='HEALTH' order by "createdAt" desc limit 1),'nada')`);
const check = async (p: Page, w: string, sel = "main") => {
  errors.push(...(await a11y(p, w, WCAG22)));
  need(!(await hScroll(p)), `${w}: scroll horizontal`);
  const bad = await smallTargets(p, sel, { includeInline: true });
  need(!bad.length, `${w}: objetivos < 44 px: ${bad.join(", ")}`);
};

// 1. Una cuenta que aceptó las condiciones pero no la salud
const a = user("salud", true);
sql(`delete from "Consent" where "userId"='${a.id}' and purpose='HEALTH'`);
const p = await page();
await login(p, a);
await go(p, "/recovery");
await p.getByTestId("health-consent-missing").waitFor();
const save = p.getByRole("button", { name: "Guardar y calcular readiness" });
await save.click();
const dialog = p.getByTestId("health-consent");
await dialog.waitFor();
const accept = dialog.getByRole("button", { name: "Aceptar y guardar" });
need(!(await dialog.getByRole("checkbox").isChecked()), "la casilla de salud nace marcada");
need(await accept.isDisabled(), "se puede aceptar sin marcar la casilla");
for (const scheme of ["light", "dark"] as const) {
  await p.emulateMedia({ colorScheme: scheme });
  await check(p, `consentimiento de salud (${scheme})`, "[data-testid=health-consent]");
}
await p.emulateMedia({ colorScheme: "light" });
if (process.env.SHOTS_DIR) await p.screenshot({ path: `${process.env.SHOTS_DIR}/consentimiento-salud.png` });
await dialog.getByRole("button", { name: "Ahora no" }).click();
await dialog.waitFor({ state: "detached" });
need(rows(a.id) === "0" && granted(a.id) === "nada", "«Ahora no» guarda o anota algo");
log("sin consentimiento no se guarda, y la casilla nace sin marcar");

await save.click();
await dialog.getByRole("checkbox").check();
await accept.click();
await dialog.waitFor({ state: "detached" });
for (let i = 0; i < 20 && rows(a.id) !== "1"; i++) await p.waitForTimeout(250);
need(rows(a.id) === "1", "tras aceptar no se guarda lo que se estaba enviando");
need(granted(a.id) === "true", "no queda anotado el consentimiento");
await go(p, "/recovery");
need((await p.getByTestId("health-consent-missing").count()) === 0, "el aviso sigue tras aceptar");
log("aceptar guarda en el mismo envío");

// 2. Retirarlo borra
await go(p, "/settings/privacy");
await setLargeHc(p, true);
await go(p, "/settings/privacy");
await check(p, "privacidad (letra 130 + hc)");
await setLargeHc(p, false);
await go(p, "/settings/privacy");
await p.getByTestId("health-consent-controls").getByRole("button", { name: "Retirar y borrar mis datos de salud" }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Retirar y borrar" }).click();
await p.getByText("Consentimiento retirado y datos de salud borrados").waitFor();
need(rows(a.id) === "0" && granted(a.id) === "false", "retirar no borra o no se anota");
log("retirar borra la salud guardada");

// 3. Pantalla de condiciones: la salud es opcional y va aparte
for (const wants of [false, true]) {
  const u = user(wants ? "condsi" : "condno", false);
  const q = await page();
  await login(q, u);
  await q.getByTestId("terms-health").waitFor();
  need(!(await q.locator("input[name=health]").isChecked()), "la salud nace marcada en las condiciones");
  if (!wants) await check(q, "condiciones con salud");
  await q.getByRole("checkbox", { name: /^He leído y acepto/ }).check();
  if (wants) await q.locator("input[name=health]").check();
  await q.getByRole("button", { name: "Aceptar y continuar" }).click();
  await q.getByRole("navigation").first().waitFor();
  need(granted(u.id) === (wants ? "true" : "nada"), `condiciones: salud ${wants ? "sí" : "no"} marcada y queda «${granted(u.id)}»`);
}
log("condiciones: la salud es opcional");

// 4. Hoja informativa pública
const pub = await page();
await go(pub, "/legal/fichas");
need(/Nada de salud/.test(await pub.locator("main").innerText()), "la hoja informativa no se abre sin sesión");
errors.push(...(await a11y(pub, "/legal/fichas", WCAG22)));
log("hoja informativa pública");

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("OK salud");
