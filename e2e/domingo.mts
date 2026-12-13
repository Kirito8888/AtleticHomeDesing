// v3.8 AT7a · «Domingo» a 390 px (datos sintéticos): anoto perímetros y los 6 pliegues desde la interfaz y subo una foto
// de progreso; en la BD nada está en claro (medidas cifradas, foto cifrada en disco) y una toma antigua en claro se cifra
// al abrir la página; la tendencia muestra las medidas y «—» (sin dato, nunca 0) en las semanas sin toma; el tope de
// fotos por domingo de Ajustes manda; otra cuenta y entrenadora (aun con RECOVERY + COACH_RECOVERY) 404; la exportación
// sin sensitive=1 no las trae; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:domingo
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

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
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("domingo");
const other = mkUser("domingob");
const coach = mkUser("domingoc", "COACH");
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
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dow = (new Date(`${madridToday}T00:00:00Z`).getUTCDay() + 6) % 7;
const sunday = shift(madridToday, 6 - dow);
// PNG 2×2 sintético (el navegador lo vuelve a codificar a JPEG antes de subirlo)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEUlEQVR4nGP4z8DA8B+MgBgAHfAD/dPQfSYAAAAASUVORK5CYII=", "base64");

// Una toma antigua EN CLARO (como las de v1.6–v3.7), de hace 3 semanas: al abrir la página se cifra
const oldDay = shift(madridToday, -21);
psql(`insert into "BodyMeasure"(id,"userId",date,data,"createdAt") values ('dm${stamp}','${mine}','${oldDay}','{"girths":{"cintura":73.25},"skinfolds":{}}',now())`);

// 1) Anotar perímetros y los 6 pliegues desde la interfaz
const p = await mk(me);
await p.goto(B + "/recovery/domingo", { waitUntil: "load" });
await p.waitForTimeout(800);
const intro = await p.locator("main").innerText();
need(/solo los ves tú/.test(intro) && /ISAK/.test(intro), "falta el aviso de que solo lo ves tú y de que el ISAK va aparte");
need(psql(`select count(*) from "BodyMeasure" where "userId"='${mine}' and data is not null`) === "0", "la toma antigua sigue en claro tras abrir la página");
await p.fill("#g-cintura", "71,5");
await p.fill("#g-muslo", "55,75");
for (const [k, v] of [["triceps", "10"], ["subescapular", "9"], ["supraespinal", "7"], ["abdominal", "12"], ["muslo", "14"], ["gemelo", "8,5"]]) await p.fill(`#s-${k}`, v);
await p.getByRole("button", { name: "Guardar medidas" }).click();
await p.waitForFunction(() => /71,5 cm/.test(document.querySelector("[data-testid=trend-table]")?.textContent ?? ""), null, { timeout: 10_000 });
const table = await p.getByTestId("trend-table").innerText();
need(/60,5 mm/.test(table), `la tendencia no muestra la suma de pliegues: ${table.replace(/\n/g, " ").slice(0, 300)}`);
need(/73,3 cm|73,2 cm/.test(table), "la tendencia no muestra la toma antigua (ya cifrada)");
need(/—/.test(table), "una semana sin toma debería salir como «—»");
need(!/\b0 cm|\b0 mm/.test(table), "una semana sin dato sale como 0");
log("medidas: perímetros y pliegues desde la interfaz; tendencia con suma, toma antigua y «—» sin dato");

// 2) Foto de progreso desde la interfaz
await p.locator('input[aria-label="Añadir foto de progreso"]').setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
await p.getByRole("list", { name: "Fotos de este domingo" }).waitFor({ timeout: 10_000 });
const photos = (await (await p.request.get(B + "/api/recovery/progress-photos")).json()) as Array<{ id: string; sunday: string }>;
need(photos.length === 1 && photos[0].sunday === sunday, `foto guardada al domingo ${sunday}: ${JSON.stringify(photos)}`);
const photoId = photos[0]?.id ?? "x";
await p.getByRole("list", { name: "Fotos de este domingo" }).getByRole("button").first().click();
await p.waitForFunction(() => (document.querySelector('img[alt="Foto de progreso"]') as HTMLImageElement | null)?.naturalWidth === 2, null, { timeout: 10_000 });
const img = await p.request.get(B + `/api/recovery/progress-photos/${photoId}`);
need(img.headers()["content-type"] === "image/jpeg" && /no-store/.test(img.headers()["cache-control"] ?? ""), "la foto no se sirve como JPEG sin caché");
log("foto: subida, al domingo de la semana, se ve al pulsar");

// 3) En la BD nada en claro: medidas solo en `sealed`, la foto cifrada en disco
const raw = psql(`select coalesce(data::text,'') || '|' || coalesce(sealed,'') from "BodyMeasure" where "userId"='${mine}'`);
need(!/cintura|muslo|triceps|71\.5|55\.75|73\.25|"girths"/.test(raw), "hay medidas en claro en la BD");
need(psql(`select count(*) from "BodyMeasure" where "userId"='${mine}' and (data is not null or sealed is null)`) === "0", "alguna toma sin cifrar");
const rel = psql(`select path from "ProgressPhoto" where id='${photoId}'`);
if (process.env.UPLOAD_DIR) {
  // el servidor de pruebas corre desde `.next/standalone`: una ruta relativa se resuelve allí
  const file = [path.resolve(process.env.UPLOAD_DIR, mine, rel), path.resolve(".next/standalone", process.env.UPLOAD_DIR, mine, rel)].find((f) => existsSync(f));
  need(Boolean(file), "no encuentro el fichero cifrado de la foto");
  const blob = file ? readFileSync(file) : Buffer.alloc(0);
  need(!(blob[0] === 0xff && blob[1] === 0xd8) && !blob.includes(Buffer.from("JFIF")), "la foto está en claro en el disco");
}
log("cifrado: medidas y foto sin nada en claro");

// 4) Tope de Ajustes: 1 foto por domingo → la segunda se rechaza
await p.goto(B + "/settings#fotos-progreso", { waitUntil: "load" });
await p.fill("#pp-n", "1");
await p.fill("#pp-mb", "1");
await p.getByRole("button", { name: "Guardar topes" }).click();
await p.waitForTimeout(800);
const up2 = await p.request.post(B + "/api/recovery/progress-photos", { multipart: { file: { name: "f.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("sintetica")]) }, day: madridToday } });
need(up2.status() === 409, `el tope de 1 foto por domingo no se aplica: ${up2.status()}`);
await p.goto(B + "/recovery/domingo", { waitUntil: "load" });
need(/1 de 1 fotos/.test(await p.getByTestId("progress-photos").innerText()), "la página no refleja el tope de Ajustes");
log("Ajustes: el tope de fotos por domingo manda");

// 5) Otra cuenta 404 y entrenadora 404 (aun con RECOVERY + COACH_RECOVERY)
const measureId = ((await (await p.request.get(B + "/api/recovery/body")).json()) as Array<{ id: string }>)[0].id;
const o = await mk(other);
need(((await (await o.request.get(B + "/api/recovery/body")).json()) as unknown[]).length === 0, "otra cuenta ve medidas ajenas");
need((await o.request.get(B + `/api/recovery/progress-photos/${photoId}`)).status() === 404, "otra cuenta ve la foto");
need((await o.request.delete(B + `/api/recovery/progress-photos/${photoId}`)).status() === 404, "otra cuenta borra la foto");
need((await o.request.delete(B + `/api/recovery/body/${measureId}`)).status() === 404, "otra cuenta borra una medida");
need((await o.request.get(B + `/api/recovery/body?athleteId=${mine}`)).status() === 404, "otra cuenta pide mis medidas por athleteId");
await o.context().close();
const coachId = uid(coach.email);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('dm${stamp}','${coachId}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
psql(`insert into "Consent"(id,"userId",purpose,version,granted,"createdAt") values ('dm${stamp}','${mine}','COACH_RECOVERY','e2e',true,now())`);
const c = await mk(coach);
for (const u of [`/api/recovery/body?athleteId=${mine}`, `/api/recovery/progress-photos?athleteId=${mine}`, `/api/recovery/progress-photos/${photoId}?athleteId=${mine}`]) {
  need((await c.request.get(B + u)).status() === 404, `la entrenadora no recibe 404 en ${u}`);
}
const ctexts = (await Promise.all([`/api/recovery?athleteId=${mine}`, "/api/coach/athletes"].map(async (u) => (await c.request.get(B + u)).text()))).join("\n");
need(!/71[.,]5|55[.,]75|cintura/.test(ctexts), "la entrenadora ve medidas del domingo");
await c.context().close();
log("aislamiento: otra cuenta y entrenadora 404");

// 6) Exportación: solo con sensitive=1
const exp = async (q: string) => (await p.request.get(B + `/api/account/export${q}`)).text();
const plain = await exp("?modules=recovery");
need(!/"bodyMeasures"|"progressPhotos":\[|71\.5/.test(plain), "la exportación sin sensitive trae medidas o fotos");
const full = JSON.parse(await exp("?modules=recovery&sensitive=1"));
need(full.recovery?.bodyMeasures?.length === 2 && full.recovery?.progressPhotos?.length === 1, `con sensitive=1 faltan medidas o fotos: ${JSON.stringify(full.recovery?.bodyMeasures)?.slice(0, 200)}`);
need(Boolean(full.notice), "la exportación pierde el pie de autoría");
log("exportación: solo con sensitive=1");

// 6b) AT7b · ajuste de kcal por medidas: borrador dentro de topes, «Aceptar» cambia el objetivo, menores y avisos de peso
{
  const rows: string[] = [];
  const weights: string[] = [];
  for (let i = 1; i <= 30; i++) {
    const dd = `('${madridToday}'::date - ${i})`;
    rows.push(`('ma${stamp}a${i}','${mine}',${dd},'LUNCH','Comida',500,1400,60,180,40)`, `('ma${stamp}b${i}','${mine}',${dd},'DINNER','Cena',400,1000,50,120,30)`);
    if (i % 3 === 0) weights.push(`('mw${stamp}${i}','${mine}',${dd},${(65 + (0.2 / 7) * i).toFixed(3)},now())`);
  }
  psql(`insert into "Macros"(id,"userId",date,"mealType","customName","quantityG",kcal,"proteinG","carbsG","fatG") values ${rows.join(",")}`);
  psql(`insert into "RecoveryMetrics"(id,"userId",date,"bodyWeightKg","updatedAt") values ${weights.join(",")}`);
  psql(`insert into "NutritionGoal"(id,"userId","effectiveFrom",kcal,"proteinG","carbsG","fatG") values ('mg${stamp}','${mine}','${madridToday}'::date - 40,2300,120,300,65)`);
  psql(`insert into "AthleteProfile"(id,"userId","birthDate","heightCm","updatedAt") values ('mp${stamp}','${mine}','1995-05-01',175,now()) on conflict ("userId") do update set "birthDate"='1995-05-01', "heightCm"=175`);

  // Sin regla: apagado, nunca se propone un valor
  await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
  need(/no hay ninguna regla/.test(await p.getByTestId("measure-adjust").innerText()), "sin regla, el ajuste por medidas debería decir que está apagado");
  // La cintura bajó de 73,25 a 71,5 cm en 3 semanas: la regla (propia, sintética) propone +100 kcal
  const mkRule = await p.request.post(B + "/api/settings/rules", { data: { key: "ajuste", kind: "measure-adjust", enabled: false, params: { metric: "waist", when: "down", change: 1, weeks: 3, kcal: 100 } } });
  need(mkRule.status() === 201, `alta de la regla de ajuste: ${mkRule.status()}`);
  await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
  need(/no hay ninguna regla/.test(await p.getByTestId("measure-adjust").innerText()), "una regla recién creada nace desactivada: no debe proponer nada");
  need((await p.request.patch(B + "/api/settings/rules/ajuste", { data: { enabled: true } })).ok(), "no se pudo activar la regla");
  await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
  const kcalTxt = await p.getByTestId("measure-adjust-kcal").innerText({ timeout: 8000 }).catch(() => "");
  const proposed = Number(kcalTxt.replace(/\D/g, ""));
  need(proposed === 2400, `el borrador debería ser 2400 kcal (2300 + 100, dentro de los topes): «${kcalTxt}»`);
  need(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), "scroll horizontal en el ajuste por medidas");
  need((JSON.parse(psql(`select coalesce(json_agg(kcal),'[]') from "NutritionGoal" where "userId"='${mine}'`)) as number[]).join() === "2300", "el borrador cambió el objetivo sin «Aceptar»");
  await p.getByRole("button", { name: "Aceptar como objetivo desde hoy" }).last().click();
  await p.waitForFunction(() => /Ya aceptaste un ajuste/.test(document.querySelector("[data-testid=measure-adjust]")?.textContent ?? ""), null, { timeout: 10_000 }).catch(() => need(false, "tras aceptar no queda «Ya aceptaste un ajuste»"));
  need(psql(`select kcal from "NutritionGoal" where "userId"='${mine}' order by "effectiveFrom" desc limit 1`) === "2400", "al aceptar no cambió el objetivo a 2400");
  need((await p.request.post(B + "/api/nutrition/measure-adjust/accept")).status() === 409, "un segundo «Aceptar» el mismo día debería dar 409");
  need((await p.request.get(B + "/api/nutrition/measure-adjust/accept")).status() === 405, "accept debe ser solo-POST");
  log("ajuste por medidas: borrador 2400 kcal, «Aceptar» cambia el objetivo, otro mismo día 409");

  // Menor de edad: solo mantener, el servidor da 403
  const m = await mk(other);
  psql(`insert into "AthleteProfile"(id,"userId","birthDate","updatedAt") values ('mq${stamp}','${uid(other.email)}','${new Date().getUTCFullYear() - 16}-01-01',now()) on conflict ("userId") do update set "birthDate"='${new Date().getUTCFullYear() - 16}-01-01'`);
  await m.request.post(B + "/api/settings/rules", { data: { key: "ajuste", kind: "measure-adjust", enabled: false, params: { metric: "waist", when: "down", change: 1, weeks: 3, kcal: -100 } } });
  await m.request.patch(B + "/api/settings/rules/ajuste", { data: { enabled: true } });
  const mv = (await (await m.request.get(B + "/api/nutrition/measure-adjust")).json()) as { draft?: { status: string; code?: string } };
  need(mv.draft?.status === "none" && mv.draft.code === "maintain_only", `un menor no debería tener borrador: ${JSON.stringify(mv.draft)}`);
  need((await m.request.post(B + "/api/nutrition/measure-adjust/accept")).status() === 403, "un menor puede aceptar un ajuste de kcal");
  need(psql(`select count(*) from "NutritionGoal" where "userId"='${uid(other.email)}'`) === "0", "un menor tiene objetivo creado por el ajuste");
  await m.context().close();
  log("menores: solo mantener (sin borrador y 403)");

  // Los avisos de peso son reglas desactivables: desactivados no vuelven
  for (const [key, kind, params] of [["weight-min", "weight-min", { kg: 200 }], ["weight-up", "weight-gain", { kg: 0.1 }]] as const) {
    await p.request.post(B + "/api/settings/rules", { data: { key, kind, enabled: false, params } });
    await p.request.patch(B + `/api/settings/rules/${key}`, { data: { enabled: true } });
  }
  await p.goto(B + "/", { waitUntil: "load" });
  need(/Peso por debajo de 200 kg/.test(await p.locator("main").innerText()), "con la regla de peso mínimo activa debería salir el aviso en «Hoy»");
  for (const key of ["weight-min", "weight-up"]) await p.request.patch(B + `/api/settings/rules/${key}`, { data: { enabled: false } });
  await p.goto(B + "/", { waitUntil: "load" });
  need(!/Peso por debajo de 200 kg/.test(await p.locator("main").innerText()), "desactivada la regla de peso, el aviso sigue saliendo");
  await p.reload();
  need(!/Peso por debajo de 200 kg/.test(await p.locator("main").innerText()), "el aviso de peso volvió tras recargar");
  log("avisos de peso: desactivados no vuelven");
}

// 7) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  for (const pth of ["/recovery/domingo", "/nutrition/gasto"]) {
    await page.goto(B + pth, { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => ((d as HTMLDetailsElement).open = true)));
    errors.push(...(await a11y(page, `${pth} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${pth} (${tag})`);
    const bad = await smallTargets(page);
    need(!bad.length, `controles < 44 px ${pth} (${tag}): ${bad.join(", ")}`);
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
console.log("OK domingo");
