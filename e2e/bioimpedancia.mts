// NC10a · Báscula (bioimpedancia) separada del ISAK a 390 px: envío por Atajo (dryRun y real), el ISAK no cambia,
// la gráfica de % de grasa lleva las dos series con su leyenda y su tabla, y axe en claro, oscuro y .hc. Datos sintéticos.
//   BASE_URL=http://localhost:3000 npm run e2e:bioimpedancia
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => { if (!ok) errors.push(msg); };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 120;
const email = `bia-${Date.now()}@e2e.test`;
const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Atleta Bascula", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = o.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear el usuario");
const mk = async (colorScheme: "light" | "dark") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const p: Page = await mk("light");
const madrid = (back: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(Date.now() - back * 86_400_000));

// 1) Token y envío del Atajo: dryRun no guarda; el envío real guarda grasa (fracción) y masa magra (lb)
await p.goto(B + "/settings#apple-fitness", { waitUntil: "load" });
await p.waitForTimeout(1500);
await p.getByTestId("apple-token-create").click();
await p.getByTestId("apple-token-fresh").waitFor();
const token = (await p.getByTestId("apple-token-value").innerText()).trim();
const send = (body: unknown, q = "") => p.context().request.post(`${B}/api/recovery/apple-health${q}`, { data: body, headers: { authorization: `Bearer ${token}` } });
const days = [6, 5, 4, 3, 2, 1, 0].map((d, i) => ({ date: madrid(d), fatPct: 0.2 + i * 0.002, leanMassKg: "132 lb", weightKg: 70 }));
const dry = await send({ days }, "?dryRun=1");
const dj = (await dry.json()) as { dryRun?: boolean; days?: Array<{ bodyFatPct: number | null; leanMassKg: number | null }> };
need(dry.status() === 200 && dj.dryRun === true && dj.days?.[0]?.bodyFatPct === 20 && Math.abs((dj.days?.[0]?.leanMassKg ?? 0) - 59.87) < 0.1, `dryRun: ${dry.status()} ${JSON.stringify(dj).slice(0, 200)}`);
await p.goto(B + "/recovery", { waitUntil: "load" });
log("dryRun entiende fracción y lb sin guardar");
const real = await send({ days });
const rj = (await real.json()) as { saved: number };
need(real.status() === 200 && rj.saved >= 21, `envío real: ${real.status()} ${JSON.stringify(rj)}`);
log("envío real guardado");

// 2) Un ISAK real (otra fuente) y la gráfica con las dos series
const isak = { date: madrid(2), sex: "M", weightKg: 75, heightCm: 178, triceps: 10, subscapular: 9, biceps: 5, iliacCrest: 12, supraspinale: 7, abdominal: 12, frontThigh: 11, medialCalf: 6, armFlexedGirth: 33.5, calfGirth: 37, humerusBreadth: 7, femurBreadth: 9.8, wristBreadth: 5.7 };
const sv = await p.request.post(B + "/api/health/body-composition", { data: isak });
need(sv.ok(), `guardar ISAK: ${sv.status()}`);
const count = async () => ((await (await p.request.get(B + "/api/health/body-composition")).json()) as { records?: unknown[]; data?: unknown[] }).records?.length ?? -1;
need((await count()) === 1, "BodyComposition debe tener solo la medición ISAK (la báscula no crea filas)");
await send({ days: [{ date: madrid(0), fatPct: 0.25 }] });
need((await count()) === 1, "un nuevo envío de báscula no debe añadir filas al ISAK");
await p.goto(B + "/nutrition/composition", { waitUntil: "load" });
await p.waitForTimeout(2500);
const card = p.getByTestId("grasa-por-fuente");
await card.waitFor();
const txt = await card.innerText();
need(/bioimpedancia \(báscula\)/.test(txt), "falta la leyenda «bioimpedancia (báscula)»");
need(/±2/.test(txt), "falta la banda de ±2 puntos");
await card.locator("summary").click();
const head = (await card.locator("thead").innerText()).replace(/\s+/g, " ");
need(/ISAK %/.test(head) && /Báscula/.test(head), `tabla accesible sin las dos columnas: ${head}`);
const isakCells = await card.locator("tbody tr td:nth-child(2)").allInnerTexts();
need(isakCells.filter((c) => c !== "—").length === 1, "el ISAK debe tener un único punto, sin mezclarse con la báscula");
need((await p.getByTestId("grafica-grasa").count()) === 1, "falta la gráfica");
// «Las 4 masas» sigue siendo solo del ISAK
const masas = await p.getByText("Las 4 masas", { exact: true }).count();
need(masas === 1, "falta «Las 4 masas»");
need(!(await p.locator("main").innerText()).includes("APPLE_BIA"), "el origen interno no debe verse");
log("gráfica con las dos series, leyenda y tabla; el ISAK sigue con una fila");

// 3) Entrenadora/otra cuenta: el campo nuevo no sale de /api/recovery para quien no es la dueña (cubierto en integración); aquí, la dueña sí lo ve
const own = JSON.stringify(await (await p.request.get(`${B}/api/recovery?from=${madrid(8)}&to=${madrid(0)}`)).json());
need(/leanMassKg/.test(own), "la dueña debe ver su masa magra de báscula");

// 4) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  await page.goto(B + "/nutrition/composition", { waitUntil: "load" });
  await page.waitForTimeout(2000);
  await page.getByTestId("grasa-por-fuente").waitFor();
  errors.push(...(await a11y(page, `/nutrition/composition (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  const bad = await smallTargets(page);
  need(!bad.length, `controles < 44 px (${tag}): ${bad.join(", ")}`);
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
const d = await mk("dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("e2e:bioimpedancia OK");
