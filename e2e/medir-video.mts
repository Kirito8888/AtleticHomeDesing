// v3.18 V3 · Medir sobre el vídeo a 390 px. Vídeo sintético de ffmpeg a 240 fps: un cuadrado blanco sale a 35° y 18 m/s
// (100 px = 1 m) con su gravedad; hay una línea horizontal, una marca fija y una regla de 2 m. Se mide tocando la pantalla:
// ángulo y velocidad reales dentro del margen; sin escala no hay velocidad; se reabre y sigue igual; dibujo con ángulo de
// tres puntos, lupa (se lee su imagen), arrastre fino, deshacer y borrar; aviso al cambiar el vídeo; otra cuenta y la
// entrenadora 404; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:medir-video
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Locator, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};

// ---------- Lanzamiento sintético ----------
const [W, H, FPS, PPM, RELEASE] = [640, 360, 240, 100, 48]; // suelta en el fotograma 48 (0,2 s)
const [ANGLE, SPEED] = [35, 18];
const [VX, VY] = [SPEED * Math.cos((ANGLE * Math.PI) / 180) * PPM, SPEED * Math.sin((ANGLE * Math.PI) / 180) * PPM];
const [X0, Y0] = [120, 250];
const FIXED = { x: 604, y: 44 };
const RULER = { a: { x: 300, y: 320 }, b: { x: 500, y: 320 } }; // 2 m
/** Centro del implemento en el fotograma `n`. */
const ball = (n: number) => {
  const t = Math.max(0, n - RELEASE) / FPS;
  return { x: X0 + VX * t, y: Y0 - VY * t + (9.81 * PPM * t * t) / 2 };
};
const dir = mkdtempSync(path.join(tmpdir(), "atlenza-medir-"));
const clipFile = path.join(dir, "salida.mp4");
const T = `max(0,(n-${RELEASE + 1})/${FPS})`; // el primer fotograma de `overlay` es n = 1
execFileSync("ffmpeg", [
  "-v", "error", "-y",
  "-f", "lavfi", "-i", `color=0x303030:s=${W}x${H}:r=${FPS}:d=0.6,format=yuv444p,drawbox=0:340:${W}:2:white:fill,drawbox=${FIXED.x - 4}:${FIXED.y - 4}:8:8:white:fill,drawbox=300:319:200:2:white:fill`,
  "-f", "lavfi", "-i", `color=white:s=8x8:r=${FPS}:d=0.6,format=yuv444p`,
  "-filter_complex", `[0][1]overlay=x='${X0 - 4}+${VX}*${T}':y='${Y0 - 4}-${VY}*${T}+${(9.81 * PPM) / 2}*${T}*${T}':format=yuv444,format=yuv420p`,
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-g", "60", "-bf", "0", "-movflags", "+faststart", clipFile,
]);
const CLIP = readFileSync(clipFile);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("med");
const other = mkUser("medb");
const coach = mkUser("medc", "COACH");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(2000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

const p = await mk(me);
const res = await p.request.post(B + "/api/training/sessions", { data: { date: today, type: "TECHNICAL", status: "COMPLETED", sessionRpe: 5, durationSec: 3600, title: "Medir", technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [{ markM: 51, isFoul: false, isMeasured: true }] } } });
need(res.ok(), `alta de la sesión: ${res.status()}`);
const sid = ((await res.json()) as { id: string }).id;
const attempt = psql(`select a.id from "TechnicalAttempt" a join "TechnicalSession" t on t.id=a."technicalSessionId" where t."sessionId"='${sid}'`);
const up = await p.request.post(`${B}/api/training/throw-videos?attemptId=${attempt}&durationMs=600`, { headers: { "content-type": "video/mp4", origin: B }, data: CLIP });
need(up.status() === 201, `subida: ${up.status()}`);
const vid = ((await up.json()) as { id: string }).id;

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const axe = async (page: Page, what: string) => errors.push(...[...(await a11y(page, what, WCAG22)), ...(await smallTargets(page))].map((x: unknown) => `a11y ${what}: ${JSON.stringify(x)}`));
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `${name}.png`) }).catch(() => undefined);
};
const open = async (page: Page) => {
  await page.goto(`${B}/training/${sid}`, { waitUntil: "load" });
  await page.waitForTimeout(1000);
  await button(page, "Ver vídeo, intento 1").click();
  await button(page, "Medir").click({ timeout: 20_000 });
  await page.getByTestId("measure-panel").waitFor();
};
/** Toca el vídeo en un punto dado en píxeles del vídeo. */
const touch = async (page: Page, at: { x: number; y: number }) => {
  const stage = page.getByTestId("measure-stage");
  await stage.scrollIntoViewIfNeeded();
  const b = (await stage.boundingBox())!;
  await page.mouse.click(b.x + (at.x * b.width) / W, b.y + (at.y * b.height) / H);
};
const settled = (page: Page) => page.waitForFunction(() => !document.querySelector<HTMLVideoElement>('[data-testid="video-viewer"] video')!.seeking);
const place = async (page: Page, at: { x: number; y: number }) => {
  await settled(page);
  await touch(page, at);
  await button(page, "Fijar").click();
};
const frameNow = async (page: Page) => Number(/Fotograma (\d+)/.exec(await page.getByTestId("measure-tool").innerText())![1]) - 1;
/** Brillo del centro de la lupa: el implemento es blanco sobre gris. */
const loupe = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="measure-loupe"]')!;
    return c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data[1];
  });
const saved = async (page: Page) => page.getByTestId("measure-status").getByText("Guardado", { exact: true }).waitFor({ timeout: 10_000 });
const results = (page: Page) => page.getByTestId("measure-results").innerText();
const read = (txt: string, name: string, unit: string) => {
  const m = new RegExp(`${name}\\s+(-?[\\d,]+)${unit === "°" ? unit : ""} ± ([\\d,]+)${unit}`).exec(txt);
  return m ? { value: Number(m[1].replace(",", ".")), margin: Number(m[2].replace(",", ".")) } : null;
};

// 1) Al entrar en «Salida» no hay ningún número: se dice lo que falta
await open(p);
await p.getByRole("radio", { name: "Salida" }).click();
let out = await results(p);
need(/suelta y los fps/.test(out) && /horizontal/.test(out) && !/±/.test(out), `vacío debería decir lo que falta: ${out}`);
await axe(p, "salida vacía");
log("sin marcas: se dice qué falta y no hay ningún número");

// 2) Suelta y fps, horizontal y puntos (el primero, dos veces)
await button(p, "Marcar la suelta").click();
await p.getByRole("slider", { name: "Fotograma" }).fill(String(RELEASE));
need((await p.getByRole("textbox", { name: "Fps de grabación" }).inputValue()) === String(FPS), "no propone 240 fps");
await button(p, "Marcar la suelta aquí").click();
await p.getByRole("slider", { name: "Fotograma" }).fill("5");
await button(p, "Marcar la horizontal").click();
need((await frameNow(p)) === RELEASE, "la horizontal debería marcarse en la suelta");
await place(p, { x: 20, y: 341 });
await place(p, { x: 620, y: 341 });
await button(p, "Marcar puntos").click();
need((await frameNow(p)) === RELEASE + 2, `debería ir 2 fotogramas tras la suelta: ${await frameNow(p)}`);
await settled(p);
await touch(p, ball(RELEASE + 2));
await p.waitForTimeout(200);
need((await loupe(p)) > 200, `la lupa no enseña el implemento donde se toca: ${await loupe(p)}`);
await shot(p, "medir-lupa");
await axe(p, "marcando con lupa");
await button(p, "Fijar").click();
need(/sin mirar dónde lo pusiste/.test(await p.getByTestId("measure-tool").innerText()), "no pide repetir el primer punto");
await place(p, { x: ball(RELEASE + 2).x + 1, y: ball(RELEASE + 2).y });
for (let k = 2; k <= 12; k++) {
  const n = await frameNow(p);
  need(n === RELEASE + 2 * k, `punto ${k}: fotograma ${n}`);
  await settled(p);
  await touch(p, ball(n));
  await p.waitForTimeout(100);
  need((await loupe(p)) > 200, `punto ${k}: la imagen no es la del fotograma ${n}`);
  await button(p, "Fijar").click();
}
// deshacer quita el último punto y vuelve a su fotograma
await button(p, "Deshacer").click();
need((await frameNow(p)) === RELEASE + 24 && /11 puntos/.test(await p.getByTestId("point-count").innerText()), "deshacer no quita el último punto");
await place(p, ball(RELEASE + 24));
await button(p, "Terminar").click();
need(!/±/.test(await results(p)) && /punto fijo/.test(await results(p)), "sin punto fijo no debería haber número");
await button(p, "Marcar el punto fijo").click();
await place(p, FIXED);
await place(p, FIXED);
await saved(p);

// 3) Hay ángulo con su margen; sin escala no hay velocidad
out = await results(p);
const free = read(out, "Ángulo de salida", "°");
need(Boolean(free) && Math.abs(free!.value - ANGLE) <= free!.margin, `ángulo sin escala fuera del margen: ${out}`);
need(!/ m\/s/.test(out) && /Velocidad de salida\s+sin número/.test(out) && /escala/.test(out), `sin escala no debe haber velocidad: ${out}`);
log(`sin escala: ${free?.value}° ± ${free?.margin}° (real ${ANGLE}°) y ninguna velocidad`);

// 4) Con la escala: velocidad dentro del margen y ángulo más fino
await p.getByRole("textbox", { name: "Longitud real (m)" }).fill("2");
await button(p, "Marcar la escala").click();
await place(p, RULER.a);
await place(p, RULER.b);
await saved(p);
out = await results(p);
const angle = read(out, "Ángulo de salida", "°");
const speed = read(out, "Velocidad de salida", " m/s");
need(Boolean(angle) && Math.abs(angle!.value - ANGLE) <= angle!.margin && angle!.margin < free!.margin, `ángulo con escala: ${out}`);
need(Boolean(speed) && Math.abs(speed!.value - SPEED) <= speed!.margin, `velocidad: ${out}`);
const fast = / ([\d,]+) ± ([\d,]+) km\/h/.exec(out.replace(/\s+/g, " "));
need(Boolean(fast) && Math.abs(Number(fast![1].replace(",", ".")) - SPEED * 3.6) <= Number(fast![2].replace(",", ".")), `km/h: ${out}`);
need(/Actitud de la jabalina\s+sin número/.test(out) && /punta y la cola/.test(out), "sin punta y cola no debe haber actitud");
// punta y cola a 45°: ataque = 45 − 35
await button(p, "Marcar cola y punta").click();
await place(p, { x: X0 - 60, y: Y0 + 60 });
await place(p, { x: X0 + 60, y: Y0 - 60 });
await saved(p);
out = await results(p);
const attitude = read(out, "Actitud de la jabalina", "°");
const attack = read(out, "Ángulo de ataque", "°");
need(Boolean(attitude) && Math.abs(attitude!.value - 45) <= attitude!.margin, `actitud: ${out}`);
need(Boolean(attack) && Math.abs(attack!.value - 10) <= attack!.margin, `ataque: ${out}`);
need(!/ideal|óptim|recomend/i.test(out), "hay un consejo o un ángulo ideal");
await p.getByText("Cómo se calcula y qué no incluye el margen").click();
need(/arctan/.test(await results(p)) && /cámara torcida/.test(await results(p)), "no explica la fórmula o la cámara torcida");
await axe(p, "resultados");
need((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, "la página se desborda a 390 px");
await p.getByTestId("measure-results").scrollIntoViewIfNeeded();
await shot(p, "medir-resultados");
const final = [angle, speed, attitude, attack];
log(`con escala: ${angle?.value}° ± ${angle?.margin}°, ${speed?.value} ± ${speed?.margin} m/s, actitud ${attitude?.value}°, ataque ${attack?.value}°`);

// 5) Dibujo: ángulo de 90° con arrastre fino, y línea; borrar y deshacer
await p.getByRole("radio", { name: "Dibujar" }).click();
await button(p, "Ángulo").click();
await place(p, { x: 200, y: 100 });
await place(p, { x: 200, y: 200 });
await settled(p);
await touch(p, { x: 340, y: 200 });
const cross = () => p.locator('[data-testid="measure-stage"] svg > path').last().getAttribute("d");
const before = await cross();
const box = (await p.getByTestId("measure-stage").boundingBox())!;
await p.mouse.move(box.x + 100, box.y + 100);
await p.mouse.down();
await p.mouse.move(box.x + 140, box.y + 100, { steps: 5 });
await p.mouse.up();
const x = (d: string | null) => Number(/^M(-?[\d.]+)/.exec(d ?? "")?.[1]);
const moved = x(await cross()) - x(before);
need(Math.abs(moved - (40 * 0.25 * W) / box.width) < 0.5, `arrastrar debería ir a ¼: ${moved}`);
await button(p, "Mover la marca hacia la derecha").click();
need(Math.abs(x(await cross()) - x(before) - moved - 1) < 0.01, "la flecha no mueve 1 px del vídeo");
await button(p, "Fijar").click();
const shapes = p.getByTestId("measure-shapes");
need(/Ángulo 1: (89|90)[\d,]*° ± /.test(await shapes.innerText()), `ángulo dibujado: ${await shapes.innerText()}`);
await button(p, "Línea").click();
await place(p, { x: 100, y: 300 });
await place(p, { x: 200, y: 200 });
need(/Línea 2: 4[45][\d,]*° ± /.test(await shapes.innerText()), `línea dibujada: ${await shapes.innerText()}`);
await shot(p, "medir-dibujo");
await button(p, "Borrar Línea 2").click();
need((await shapes.locator("li").count()) === 1, "borrar no quita la línea");
await button(p, "Deshacer").click();
need((await shapes.locator("li").count()) === 2, "deshacer no la devuelve");
await saved(p);
await axe(p, "dibujar");
log("dibujo: ángulo y línea con margen, arrastre fino, flechas, borrar y deshacer");

// 6) Cerrar y reabrir, y recargar en oscuro: todo igual. En la BD solo hay marcas
await button(p, "Cerrar").click();
await button(p, "Ver vídeo, intento 1").click();
await button(p, "Medir").click({ timeout: 20_000 });
await p.getByRole("radio", { name: "Salida" }).click();
const same = async (page: Page, what: string) => {
  const t = await results(page);
  const now = [read(t, "Ángulo de salida", "°"), read(t, "Velocidad de salida", " m/s"), read(t, "Actitud de la jabalina", "°"), read(t, "Ángulo de ataque", "°")];
  need(JSON.stringify(now) === JSON.stringify(final), `${what}: ${JSON.stringify(now)} en vez de ${JSON.stringify(final)}`);
};
await same(p, "al reabrir");
const d = await mk(me, "dark");
await open(d);
need((await d.getByTestId("measure-shapes").locator("li").count()) === 2, "los dibujos no siguen al recargar");
await d.getByRole("radio", { name: "Salida" }).click();
await same(d, "en otra sesión del navegador");
await axe(d, "oscuro");
await d.evaluate(() => document.documentElement.classList.add("hc"));
await axe(d, "hc");
await d.context().close();
need(psql(`select string_agg(k, ',' order by k) from "ThrowVideo", jsonb_object_keys(measure) k where id='${vid}'`) === "fixed,h,horizon,javelin,points,repeat,scale,shapes,v,w", "se guarda algo más que marcas");
log("reabierto y recargado: los mismos números; en la BD solo hay marcas");

// 7) Quitar la escala quita la velocidad; sin red se avisa y se puede guardar otra vez
await p.route("**/api/training/throw-videos/*", (r) => (r.request().method() === "PATCH" ? r.abort() : r.continue()));
await button(p, "Quitar la escala").click();
await p.getByText(/No se ha guardado/).waitFor();
need(/Velocidad de salida\s+sin número/.test(await results(p)), "sin escala sigue la velocidad");
await p.unroute("**/api/training/throw-videos/*");
await button(p, "Guardar otra vez").click();
await saved(p);
need(psql(`select measure->>'scale' is null from "ThrowVideo" where id='${vid}'`) === "t", "la escala quitada sigue en la BD");
log("quitar la escala quita la velocidad; un guardado fallido se avisa y se repite");

// 8) Solo la dueña
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('tm${stamp}','${uid(coach.email)}','${uid(me.email)}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
const stored = psql(`select md5(measure::text) from "ThrowVideo" where id='${vid}'`);
for (const who of [other, coach]) {
  const o = await mk(who);
  for (const q of ["", `?athleteId=${uid(me.email)}`]) need((await o.request.patch(`${B}/api/training/throw-videos/${vid}${q}`, { data: { measure: null }, headers: { origin: B } })).status() === 404, `${who.email} puede borrar mis medidas`);
  need((await o.request.get(`${B}/api/training/throw-videos/${vid}`)).status() === 404, `${who.email} ve el vídeo`);
  need(!(await (await o.request.get(`${B}/training/${sid}`)).text()).includes(vid), `${who.email} ve el vídeo en la sesión`);
  await o.context().close();
}
need(psql(`select md5(measure::text) from "ThrowVideo" where id='${vid}'`) === stored, "otra cuenta ha cambiado las medidas");
log("otra atleta y su entrenadora: 404");

// 9) Cambiar el vídeo avisa; borrarlo se lleva las medidas
await button(p, "Cerrar").click();
await button(p, "Cambiar vídeo, intento 1").click();
await p.getByText(/Las medidas son de este vídeo/).waitFor();
await p.getByRole("alertdialog").or(p.getByRole("dialog")).getByRole("button", { name: "Cancelar" }).click();
await button(p, "Borrar vídeo, intento 1").click();
await p.getByText(/Se borran también sus medidas/).waitFor();
await button(p, "Borrar vídeo").click();
for (let i = 0; i < 30 && psql(`select count(*) from "ThrowVideo" where id='${vid}'`) !== "0"; i++) await p.waitForTimeout(200);
need(psql(`select count(*) from "ThrowVideo" where id='${vid}'`) === "0", "el vídeo no se ha borrado");
log("cambiar avisa; borrar el vídeo borra sus medidas");

rmSync(dir, { recursive: true, force: true });
await browser.close();
if (errors.length) {
  console.error("✖ Fallos:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log("✔ e2e:medir-video");
