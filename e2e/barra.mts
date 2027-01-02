// E2E de v3.29 F6 (barra con discos) a 390 px:
// 1) sin discos propios: ejemplo rotulado y enlace · 2) registro: dibujo, texto, orden de entrada y solo se mueve lo que cambia
// · 3) no exacto: las dos opciones · 4) calentamiento · 5) mancuernas, máquina y por mano: nada · 6) tabla y cálculo de RM
// · 7) plan del día · 8) movimiento reducido · 9) axe, 44 px y sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:barra
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-unsafe-swiftshader"] });
const stamp = Date.now();
let ip = 160;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("barra");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const check = async (page: Page, where: string) => {
  await page.evaluate(() => window.scrollTo(0, 0)); // la barra fija tapa a medias lo que tenga debajo
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/barra-${n}.png`, fullPage: true });

const userId = psql(`select id from "User" where email='${me.email}'`);
const p = await mk(me);
const api = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
  const r = await p.request[method](B + path, { data, headers: { origin: B } });
  if (!r.ok()) throw new Error(`${path} ${r.status()} ${await r.text()}`);
  return r.json();
};
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const add = async (name: string) => {
  await p.getByLabel("Buscar ejercicio", { exact: true }).fill(name);
  await p.getByRole("button", { name, exact: true }).click();
  return p.getByRole("region", { name, exact: true });
};
type Block = Awaited<ReturnType<typeof add>>;
const kg = (b: Block, n: number) => b.getByRole("textbox", { name: `Peso serie ${n}`, exact: true });
const line = async (b: Block, n = 0) => flat(await b.getByTestId("plates-line").nth(n).innerText());

// 1 · Ejemplo
await p.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
const squat = await add("Sentadilla trasera");
need(/^20 kg · solo la barra \(ejemplo\)$/.test(await line(squat)), `barra vacía: «${await line(squat)}»`);
await kg(squat, 1).fill("105");
// Del más pesado al más ligero, y el cierre al final
const delays = await squat.getByTestId("barbell").evaluate((s) => [...s.querySelectorAll<SVGGElement>(":scope > g:last-of-type .plate-in")].map((g) => `${(g.parentElement as unknown as SVGGElement).dataset.plate ?? "cierre"}:${g.style.animationDelay}`));
need(delays.join() === "25:0ms,15:90ms,2.5:180ms,cierre:0ms", `orden de entrada: ${delays.join()}`);
need((await line(squat)).includes("105 kg · por lado 25 + 15 + 2,5 (ejemplo)"), `105 kg: «${await line(squat)}»`);
need(/^2,5$/m.test((await squat.getByTestId("barbell").locator("text").allInnerTexts()).join("\n")) || (await squat.getByTestId("barbell").locator("text").allTextContents()).includes("2,5"), "el disco de 2,5 no lleva sus kilos");
await p.waitForTimeout(700);
// 2 · Solo se mueve lo que cambia: 105 → 107,5 añade 1,25 y deja los demás quietos
const moved = await squat.getByTestId("barbell").evaluate((svg) => {
  (window as unknown as { kept: Element[] }).kept = [...svg.querySelectorAll("[data-plate]")];
  return (window as unknown as { kept: Element[] }).kept.length;
});
await kg(squat, 1).fill("107,5");
const after = await squat.getByTestId("barbell").evaluate((svg) => {
  const kept = (window as unknown as { kept: Element[] }).kept;
  const now = [...svg.querySelectorAll("[data-plate]")];
  return { same: now.filter((g) => kept.includes(g)).length, fresh: now.filter((g) => !kept.includes(g)).map((g) => (g as SVGGElement).dataset.plate).join(), playing: svg.getAnimations({ subtree: true }).filter((a) => (a as CSSAnimation).animationName === "plate-in").length };
});
need(moved === 6 && after.same === 6 && after.fresh === "1.25,1.25" && after.playing === 2, `cambio de peso: ${moved} ${JSON.stringify(after)}`);
await p.waitForTimeout(600);
await shot(p, "ejemplo");
await check(p, "registro con ejemplo");
log("sin discos propios: ejemplo rotulado, del más pesado al más ligero, y solo se mueve lo que cambia");

// Poner los míos, desde el aviso
await squat.getByTestId("plates-example").getByRole("button", { name: "Poner los míos" }).click();
const ed = squat.getByTestId("plates-editor");
await ed.getByRole("textbox", { name: "Peso de la barra" }).fill("20");
for (const [size, n] of [["20", "3"], ["10", "1"], ["5", "1"], ["2,5", "1"], ["1,25", "1"]]) await ed.getByLabel(`Parejas de ${size} kg`, { exact: true }).selectOption(n);
await ed.getByRole("button", { name: "Guardar mis discos" }).click();
await ed.waitFor({ state: "detached" });
await kg(squat, 1).fill("162,5");
need((await line(squat)).endsWith("162,5 kg · por lado 3×20 + 10 + 1,25") && !(await squat.getByTestId("plates-example").count()), `con mis discos: «${await line(squat)}»`);
need(await kg(squat, 1).evaluate((i: HTMLInputElement) => i.scrollWidth <= i.clientWidth), "«162,5» se corta en el campo del peso");
// 3 · No exacto
await squat.getByRole("button", { name: "Repetir serie" }).click();
need((await squat.getByTestId("plates-same").count()) === 1, "la serie igual no remite a la anterior");
await kg(squat, 2).fill("103");
const odd = await line(squat, 1);
need(/no salen 103 kg/.test(odd) && /102,5 kg · por lado 2×20 \+ 1,25/.test(odd) && /105 kg/.test(odd), `no exacto: «${odd}»`);
await shot(p, "no-exacto");
await check(p, "registro, peso que no sale");
await squat.getByRole("button", { name: "Usar 105 kg en la serie 2" }).click();
need((await kg(squat, 2).inputValue()) === "105", "«Usar» no cambia el peso");
// 4 · Calentamiento
const warm = squat.getByTestId("warmup-panel");
need((await warm.getByTestId("barbell").count()) >= 2 && /por lado/.test(await warm.innerText()), "el calentamiento no enseña la barra");
// 5 · Sin barra
for (const name of ["Press de banca con mancuernas", "Hip thrust en máquina", "Jalón al pecho", "Dominadas"]) need(!(await (await add(name)).getByTestId("plates-line").count()), `salen discos en ${name}`);
await warm.scrollIntoViewIfNeeded();
await shot(p, "calentamiento");
await check(p, "registro con calentamiento");
log("mis discos, las dos opciones cuando no sale, calentamiento, y nada en mancuernas, máquina, polea o peso corporal");

// 6 · RM
await api("post", "/api/training/rm", { name: "Sentadilla trasera", kg: 140, perHand: false });
await api("post", "/api/training/rm", { name: "Press banca", kg: 30, perHand: true });
await api("post", "/api/training/rm", { name: "Press de banca con mancuernas", kg: 40, perHand: false });
const d = await p.context().newPage();
await d.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
await d.goto(`${B}/training/rm`, { waitUntil: "networkidle" });
const table = d.getByRole("list", { name: "RM vigentes" });
need((await table.getByTestId("barbell").count()) === 1 && flat(await table.innerText()).includes("140 kg · por lado 3×20"), `tabla de RM: «${flat(await table.innerText())}»`);
await d.getByLabel("Ejercicio", { exact: true }).last().selectOption("Sentadilla trasera");
await d.fill("#t-kg", "120");
await d.getByRole("radiogroup", { name: "Repeticiones de la serie de test" }).getByRole("radio", { name: "5", exact: true }).click();
await d.getByRole("button", { name: "Calcular" }).click();
const result = d.getByRole("status").filter({ hasText: "RM estimada" });
await result.getByTestId("barbell").first().waitFor();
need(/140 kg/.test(await result.innerText()), `cálculo: «${flat(await result.innerText())}»`);
// El enlace «Poner los míos» del plan llega con el editor abierto
const e = await p.context().newPage();
await e.goto(`${B}/training/rm#discos`, { waitUntil: "networkidle" });
await e.getByTestId("plates-editor").waitFor({ timeout: 5000 }).catch(() => errors.push("/training/rm#discos no abre el editor"));
await e.close();
// 8 · Movimiento reducido: todo en su sitio desde el principio
need((await table.getByTestId("barbell").evaluate((s) => s.getAnimations({ subtree: true }).length)) === 0, "con movimiento reducido la barra se anima");
await shot(d, "rm-oscuro");
await check(d, "RM, oscuro");
log("tabla y cálculo de RM con su barra, sin movimiento si se pide reducido, y nada por mano");

// 7 · Plan del día
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const meso = (await api("post", "/api/planning/manual", { name: "Barra", start: today, weeks: 2, weekdays: [0, 1, 2, 3, 4, 5, 6], type: "STRENGTH" })) as { code: string };
const dayId = psql(`select d.id from "PlanDay" d join "PlanMeso" m on m.id=d."mesoId" where m."userId"='${userId}' and m.code='${meso.code}' order by d.date limit 1`);
const r = (exercise: string, load: string) => ({ exercise, sets: "3 × 5", load, rir: "2", rest: "2′", how: "" });
await api("put", `/api/planning/manual/day/${dayId}`, { title: "Fuerza", durationMin: 60, type: "STRENGTH", notes: "", rows: [r("Sentadilla trasera", "75 %"), r("Press banca", "60 kg"), r("Press de banca con mancuernas", "20 kg"), r("Curl con barra", "20 kg por mano")] });
await d.goto(`${B}/planning/plan/${dayId}`, { waitUntil: "networkidle" });
const plan = d.getByRole("list", { name: "Ejercicios" });
const planText = flat(await plan.innerText());
need((await plan.getByTestId("barbell").count()) === 2 && /105 kg · por lado 2×20 \+ 2,5/.test(planText) && /60 kg · por lado 20/.test(planText), `plan del día: «${planText}»`);
await shot(d, "plan-oscuro");
await check(d, "plan del día, oscuro");
log("plan del día con la barra de cada ejercicio");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E barra OK");
