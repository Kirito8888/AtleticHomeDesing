// v3.9 AT11 · Condiciones para competir a 390 px (datos sintéticos): una competición sintética en el calendario y una
// condición «dolor de la zona ≤ n en el último día» creada en «Mis reglas» (la competición sale como opción). Sin regla
// no hay estado; sin control = «Falta dato» (nunca «Puedes»); al anotar un control por encima = «No todavía» con el
// motivo; al corregirlo con uno que la cumple = «Puedes», en «Hoy» y en la cuenta atrás. Nunca bloquea (no hay botón
// que desactive nada). Otra cuenta no ve nada (404 en la cuenta atrás). axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:competir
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
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("competir");
const other = mkUser("competirb");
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
const madrid = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 864e5));
const ZONE = `Zona competir ${stamp}`;
const COMP = `Competición sintética ${stamp}`;

const p = await mk(me);
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });

// 1) Datos sintéticos: zona propia y competición a 4 días
need((await send(p, "/api/recovery/morning/zones", { name: ZONE, side: "none", days: [1, 2, 3, 4, 5, 6, 7] })).ok(), "alta de la zona");
const evRes = await send(p, "/api/planning/events", { type: "COMPETITION", title: COMP, startAt: madrid(4) });
need(evRes.ok(), `alta de la competición: ${evRes.status()}`);
const evId = ((await evRes.json()) as { id: string }).id;
const zoneId = ((await (await p.request.get(B + "/api/recovery/morning")).json()) as { zones: { id: string; name: string }[] }).zones.find((z) => z.name === ZONE)!.id;

const state = async (path: string) => {
  await p.goto(B + path, { waitUntil: "load" });
  const card = p.getByTestId("compete-status");
  if (!(await card.count())) return { state: null as string | null, text: "" };
  return { state: await card.getAttribute("data-state"), text: (await card.innerText()).replace(/\n/g, " ") };
};
const hoy = () => state("/");
const cuenta = () => state(`/planning/competition/${evId}`);

// 2) Sin condición no hay estado (no se inventa ninguna)
need((await hoy()).state === null, "sin condición, «Hoy» muestra un estado para competir");
need((await cuenta()).state === null, "sin condición, la cuenta atrás muestra un estado");
log("sin condición: sin estado");

// 3) «Mis reglas»: la competición y la zona salen como opciones; alta desde el catálogo con los campos vacíos
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
const html = await p.content();
need(html.includes("Para competir: dolor de una zona en los días previos"), "el tipo de condición no está en el catálogo de «Mis reglas»");
const rule = await send(p, "/api/settings/rules", { key: "competir-dolor", kind: "compete-pain", enabled: true, params: { competition: `ev:${evId}`, zone: zoneId, max: 2, days: 1 } });
need(rule.ok(), `alta de la condición: ${rule.status()}`);
need((await send(p, "/api/settings/rules", { key: "competir-mal", kind: "compete-pain", enabled: true, params: { competition: `ev:${evId}`, zone: zoneId, days: 1 } })).status() === 400, "una condición sin máximo se acepta (no hay valores por defecto)");
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
need((await p.locator("main").innerText()).includes(COMP), "la regla no muestra el nombre de la competición");
log("«Mis reglas»: condición con competición y zona propias, sin valores por defecto");

// 4) Sin control = «Falta dato» (nunca «Puedes»)
let h = await hoy();
need(h.state === "missing" && /Falta dato/.test(h.text) && h.text.includes(COMP) && /D−4/.test(h.text), `sin control: ${JSON.stringify(h)}`);
need(/no hay control de la mañana/.test(h.text), "falta el motivo de «falta dato»");
log("sin control: «Falta dato» con el motivo");

// 5) Anotar el control de la mañana desde la interfaz: dolor por encima → «No todavía» con el motivo
const fill = async (v: number) => {
  await p.goto(B + "/recovery/manana", { waitUntil: "load" });
  await p.getByTestId("morning-form").waitFor();
  await p.getByRole("radiogroup", { name: `Dolor en ${ZONE} (0 a 10)` }).getByRole("radio", { name: String(v), exact: true }).click();
  await p.getByRole("button", { name: "Guardar control" }).click();
  await p.waitForFunction(
    async ([z, val]) => {
      const r = await (await fetch("/api/recovery/morning", { cache: "no-store" })).json();
      return r.check?.zones?.[z as string] === val;
    },
    [zoneId, v] as const,
    { timeout: 10_000, polling: 200 },
  );
};
await fill(6);
h = await hoy();
need(h.state === "not-yet" && /No todavía/.test(h.text) && /dolor 6\/10/.test(h.text) && /máximo 2/.test(h.text), `dolor por encima, «Hoy»: ${JSON.stringify(h)}`);
let c = await cuenta();
need(c.state === "not-yet" && /dolor 6\/10/.test(c.text), `dolor por encima, cuenta atrás: ${JSON.stringify(c)}`);
// Nunca bloquea: la página de competición sigue entera (bolsa e intentos) y no hay botón que desactive nada
const main = await p.locator("main").innerText();
need(/La bolsa/.test(main) && /Solo es un aviso: no bloquea nada/.test(main), "la cuenta atrás no deja claro que solo avisa o pierde secciones");
need((await p.getByTestId("compete-status").getByRole("button").count()) === 0, "el estado lleva un botón (no debe bloquear ni actuar)");
log("control por encima: «No todavía» con el motivo, en «Hoy» y en la cuenta atrás; no bloquea");

// 6) Terminado = al anotar el control que la cumple, pasa a «Puedes»
await fill(1);
h = await hoy();
need(h.state === "ok" && /Puedes/.test(h.text), `control que la cumple, «Hoy»: ${JSON.stringify(h)}`);
c = await cuenta();
need(c.state === "ok" && /Puedes/.test(c.text), `control que la cumple, cuenta atrás: ${JSON.stringify(c)}`);
log("control que la cumple: «Puedes» en «Hoy» y en la cuenta atrás");

// 7) Otra cuenta: ni estado ni cuenta atrás ajena
const o = await mk(other);
await o.goto(B + "/", { waitUntil: "load" });
need((await o.getByTestId("compete-status").count()) === 0, "otra cuenta ve un estado para competir");
need(!(await o.content()).includes(COMP), "otra cuenta ve la competición ajena");
need((await o.goto(B + `/planning/competition/${evId}`))?.status() === 404, "otra cuenta abre la cuenta atrás ajena");
need((await send(o, "/api/settings/rules/competir-dolor", { enabled: false }, "patch")).status() === 404, "otra cuenta pudo tocar la condición");
await o.context().close();
log("aislamiento: otra cuenta 404");

// 8) axe, 44 px en la tarjeta y sin desbordes en claro, oscuro y .hc
const pages = ["/", `/planning/competition/${evId}`, "/settings/reglas"];
const check = async (page: Page, tag: string) => {
  for (const path of pages) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(800);
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    if (path !== "/settings/reglas") {
      const bad = await smallTargets(page, "[data-testid=compete-status]");
      need(!bad.length, `controles < 44 px en el estado ${path} (${tag}): ${bad.join(", ")}`);
    }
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
  console.error(errors.filter(Boolean).join("\n"));
  process.exit(1);
}
console.log("OK competir");
