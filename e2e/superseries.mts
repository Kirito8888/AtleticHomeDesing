// E2E de v3.21 (fuerza) a 390 px, con el formulario abierto y SIN red desde el principio:
// 1) discos por lado con mi barra y mis discos · 2) calentamiento por % · 3) descendente, cluster y AMRAP · 4) superserie:
// el descanso solo al cerrar la ronda · 5) series de la semana frente a la pauta · 6) al volver la red se guarda todo una vez,
// y la ficha y Rendimiento lo muestran · 7) editar conserva tipos y superserie · 8) grupo muscular de un ejercicio propio
// · 9) otra cuenta no ve nada · 10) axe, 44 px y sin desbordes.
//   BASE_URL=http://localhost:3000 npm run e2e:superseries
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, coveredTitle, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const stamp = Date.now();
let ip = 190;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("ssme");
const other = mkUser("ssoth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const check = async (page: Page, where: string) => {
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/superseries-${n}.png`, fullPage: true });

const p = await mk(me);
const title = `Fuerza ${stamp}`;
await p.goto(B + "/training/new?type=STRENGTH", { waitUntil: "networkidle" });
await p.context().setOffline(true); // desde aquí, sin cobertura
await p.fill("#title", title);
const add = async (q: string, name: string) => {
  await p.getByLabel("Buscar ejercicio").fill(q);
  await p.getByRole("button", { name }).first().click();
  return p.getByRole("region", { name, exact: true });
};
const kg = (block: ReturnType<typeof p.getByRole>, n: number) => block.getByRole("textbox", { name: `Peso serie ${n}`, exact: true });
const val = async (block: ReturnType<typeof p.getByRole>, n: number) => (await kg(block, n).inputValue()).replace(",", ".");

// 1 · Mi barra y mis discos, y qué poner en cada lado
const squat = await add("sentadilla tr", "Sentadilla trasera");
await squat.getByRole("button", { name: "Repetir serie" }).click();
await kg(squat, 2).fill("102,5");
await squat.getByTestId("block-tools").locator("summary").click();
const ed = squat.getByTestId("plates-editor");
await ed.getByRole("textbox", { name: "Peso de la barra" }).fill("20");
for (const [size, n] of [["20", "2"], ["10", "1"], ["5", "1"], ["2,5", "1"], ["1,25", "1"]]) await ed.getByLabel(`Parejas de ${size} kg`, { exact: true }).selectOption(n);
await ed.getByRole("button", { name: "Guardar mis discos" }).click();
await ed.waitFor({ state: "detached" });
const lines = async () => (await squat.getByTestId("plates-line").allInnerTexts()).join(" | ");
need(/2×20 \+ 1,25/.test(await lines()), `discos de 102,5 kg: ${await lines()}`);
await kg(squat, 2).fill("83");
need(/no salen 83 kg/.test(await lines()), `83 kg no es exacto: ${await lines()}`);
await squat.getByRole("button", { name: "Usar 82,5 kg en la serie 2" }).click();
need((await val(squat, 2)) === "82.5", "«Usar 82,5» no cambia el peso");
await kg(squat, 2).fill("100");
log("discos por lado: exacto, y los dos más cercanos cuando no sale");

// 2 · Calentamiento por %: 40, 60 y 80 % de 100 kg, sustituye el de partida
await squat.getByRole("button", { name: "Añadir calentamiento" }).click();
const kgs: string[] = [];
for (let i = 1; i <= 4; i++) kgs.push(await val(squat, i));
need(kgs.join() === "40,60,80,100", `calentamiento: ${kgs.join()}`);
log("calentamiento por % de la carga");

// 3 · Descendente, y en otro ejercicio cluster y AMRAP
await squat.getByRole("button", { name: "Descendente", exact: true }).click();
need((await val(squat, 5)) === "80" && (await squat.getByLabel("Tipo de serie 5").inputValue()) === "DROP", "la descendente no baja a 80 kg");
const bench = await add("press ban", "Press banca");
await bench.getByRole("button", { name: "Repetir serie" }).click();
await bench.getByRole("button", { name: "Borrar serie 1" }).click();
await kg(bench, 1).fill("60");
await bench.getByRole("textbox", { name: "Repeticiones serie 1", exact: true }).fill("6");
await bench.getByLabel("Tipo de serie 1").selectOption("CLUSTER");
await bench.getByLabel("Repeticiones por bloque, serie 1").fill("2");
await bench.getByLabel("Pausa entre bloques, serie 1").fill("15");
log("descendente y cluster");

// 4 · Superserie: tras la sentadilla toca la descendente, luego el press y solo entonces el descanso
await bench.getByTestId("block-tools").locator("summary").click();
await bench.getByRole("button", { name: /Unir al ejercicio anterior/ }).click();
need(/Superserie 1 · ejercicio 2 de 2/.test(await bench.getByTestId("superset-label").innerText()), "falta la etiqueta de superserie");
const running = async () => (await p.getByRole("button", { name: "Pausar descanso" }).count()) > 0;
// «Repetir serie» ya había arrancado un descanso (como siempre): se cierra para medir solo el de la superserie
if (await running()) await p.getByRole("button", { name: "Terminar descanso" }).click();
need(!(await running()), "no se cierra el descanso anterior");
await squat.getByRole("button", { name: "Hecha serie 4" }).click();
need(/baja el peso, serie 5/.test(await squat.getByTestId("next-up").innerText()), "no avisa de la descendente");
await squat.getByRole("button", { name: "Hecha serie 5" }).click();
need(/Sin descanso: Press banca, serie 1/.test(await squat.getByTestId("next-up").innerText()), "no dice que toca el press");
need(!(await running()), "el descanso arranca a mitad de la superserie");
await bench.getByRole("button", { name: "Hecha serie 1" }).click();
await p.waitForTimeout(400);
need(await running(), "al cerrar la ronda no arranca el descanso");
await bench.getByRole("button", { name: /Añadir ronda/ }).click();
need((await squat.getByRole("button", { name: /^Hecha serie/ }).count()) === 6 && (await bench.getByRole("button", { name: /^Hecha serie/ }).count()) === 2, "la ronda no añade una serie a cada ejercicio");
await bench.getByLabel("Tipo de serie 2").selectOption("AMRAP");
await shot(p, "registro");
log("superserie: sin descanso entre ejercicios, descanso al cerrar la ronda y «Añadir ronda»");

// 5 · Series de la semana, frente a la pauta elegida aquí mismo sin red
const week = p.getByTestId("week-sets");
await week.locator("summary").first().click();
need(/Cuádriceps 2/.test(await week.innerText()) && /Pecho 2/.test(await week.innerText()), `series de la semana: ${await week.innerText()}`);
await week.getByRole("button", { name: "Elegir pauta" }).click();
await week.getByLabel("Objetivo").selectOption("fuerza");
await week.getByLabel("Nivel").selectOption("intermedio");
await week.getByRole("button", { name: "Guardar pauta" }).click();
await week.getByText("Faltan 4 para 6–12").first().waitFor({ timeout: 5000 }).catch(async () => errors.push(`pauta: ${await week.innerText()}`));
await check(p, "registro (claro)");
log("series semanales frente a la pauta, sin red");

// 6 · Guardar sin red y volver: una sesión con todo
await p.getByRole("button", { name: "Guardar sesión" }).click();
await p.getByTestId("session-queued").waitFor({ timeout: 5000 });
await p.context().setOffline(false);
const uid = psql(`select id from "User" where email='${me.email}'`);
const setsOf = () => psql(`select string_agg(coalesce(s."setType"::text,'-')||':'||coalesce(s."groupKey"::text,'-')||':'||coalesce(s."clusterReps"::text,'-')||case when s."isWarmup" then 'w' else '' end, ' ' order by s."order") from "StrengthSet" s join "StrengthSession" ss on ss.id=s."strengthSessionId" join "TrainingSession" t on t.id=ss."sessionId" where t."userId"='${uid}'`);
for (let i = 0; i < 40 && !setsOf(); i++) await p.waitForTimeout(500);
const expected = "-:1:-w -:1:-w -:1:-w -:1:- DROP:1:- -:1:- CLUSTER:1:2 AMRAP:1:-";
need(setsOf() === expected, `series guardadas: ${setsOf()}`);
need(psql(`select count(*) from "TrainingSession" where "userId"='${uid}'`) === "1", "hay más de una sesión");
const prefs = () => psql(`select (prefs::jsonb->'plates'->>'barKg')||' '||(prefs::jsonb->'weeklySets'->>'goal') from "AthleteProfile" where "userId"='${uid}'`);
for (let i = 0; i < 20 && prefs() !== "20 fuerza"; i++) await p.waitForTimeout(500);
need(prefs() === "20 fuerza", `discos y pauta no llegaron al servidor: «${prefs()}»`);
const id = psql(`select id from "TrainingSession" where "userId"='${uid}'`);
await p.goto(`${B}/training/${id}`, { waitUntil: "networkidle" });
const main = await p.locator("main").innerText();
need(/Superserie 1/.test(main) && /Descendente/.test(main) && /6 \(2\+2\+2\)/.test(main) && /AMRAP/.test(main), "la ficha de la sesión no muestra tipos y superserie");
const covered = await coveredTitle(p);
need(!covered.length, `la ficha tapa el título con: ${covered.join(", ")}`);
await shot(p, "ficha");
await p.goto(`${B}/training/performance`, { waitUntil: "networkidle" });
need(/Faltan 4 para 6–12/.test(await p.getByTestId("weekly-sets").innerText()), "Rendimiento no compara con la pauta");
log("vuelve la red: una sesión, todo guardado y visible");

// 7 · Editar sin tocar nada conserva tipos y superserie
await p.goto(`${B}/training/${id}/edit`, { waitUntil: "networkidle" });
need((await p.getByTestId("superset-label").count()) === 2, "al editar se pierde la superserie");
await p.locator("#title").fill(`${title} b`);
await p.getByRole("button", { name: "Guardar cambios" }).click();
await p.waitForURL(`${B}/training/${id}`);
need(setsOf() === expected, `tras editar: ${setsOf()}`);
log("editar conserva tipos y superserie");

// 8 · Ejercicio propio con grupo muscular y tipo de carga
await p.goto(`${B}/training/exercises`, { waitUntil: "networkidle" });
await p.getByRole("button", { name: "+ Nuevo ejercicio" }).click();
await p.fill("#ex-name", `Mi remo ${stamp}`);
await p.selectOption("#ex-load", "BARBELL");
await p.selectOption("#ex-muscle", "BACK");
await p.getByRole("button", { name: "Crear", exact: true }).click();
await p.waitForURL(/\/training\/exercises\/c/);
need((await p.locator("#ex-muscle").inputValue()) === "BACK" && (await p.locator("#ex-load").inputValue()) === "BARBELL", "el ejercicio propio pierde su grupo o su carga");
await p.locator("summary", { hasText: "Grupos de apoyo" }).click();
await p.getByRole("checkbox", { name: "Bíceps" }).click();
await p.getByRole("button", { name: "Guardar", exact: true }).click();
await p.getByText("Ejercicio guardado").waitFor();
need(psql(`select "secondaryMuscles"::text from "Exercise" where name='Mi remo ${stamp}'`) === "{BICEPS}", "no se guardan los grupos de apoyo");
await check(p, "ejercicio propio");
log("ejercicio propio con grupo y carga");

// 9 · Otra cuenta: ni la sesión ni los discos
const o = await mk(other);
need((await o.request.get(`${B}/training/${id}`)).status() === 404, "otra cuenta abre la sesión");
need(((await (await o.request.get(`${B}/api/settings/prefs`)).json()) as { plates: unknown }).plates === null, "otra cuenta ve los discos");
await o.context().close();
log("otra cuenta: nada");

// 10 · Oscuro y .hc con los paneles abiertos
const d = await mk(me, "dark");
for (const hc of [false, true]) {
  await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: hc } });
  await d.goto(`${B}/training/${id}/edit`, { waitUntil: "networkidle" });
  for (const s of await d.getByTestId("block-tools").locator("summary").all()) await s.click();
  await d.getByTestId("week-sets").locator("summary").first().click();
  await check(d, `editar (oscuro${hc ? " .hc" : ""})`);
  await d.goto(`${B}/training/performance`, { waitUntil: "networkidle" });
  errors.push(...(await a11y(d, `Rendimiento (oscuro${hc ? " .hc" : ""})`, WCAG22)));
}
await shot(d, "oscuro");
log("axe en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK superseries");
