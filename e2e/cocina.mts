// E2E de v3.25 (Estudio y Nutrición) en un móvil de 390 px (build de producción, DATABASE_URL, LIFEOS_FAKE_AI=1 como en la CI).
//   BASE_URL=http://localhost:3100 npm run e2e:cocina   (mejor: sh scripts/dev/e2e.sh v3.25)
// 1) escuchar el resumen (voz simulada: empieza, pausa, sigue, para) y mapa mental · 2) comida dictada o escrita → borrador →
//    anotar, con aviso de alérgenos; nada se anota antes · 3) receta desde foto sin IA local → mensaje claro ·
// 4) despensa que descuenta de la lista y lo comprado pasa a la despensa · 5) otra cuenta no ve nada · axe en claro y oscuro.
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3100";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const stamp = Date.now();
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

// Voz y dictado del móvil, simulados (en texto: tsx añadiría ayudas que el navegador no tiene)
const MOCK = `
  window.__spoken = [];
  let timer;
  Object.defineProperty(window, "speechSynthesis", { value: {
    getVoices: () => [],
    cancel: () => clearTimeout(timer),
    speak: (u) => { window.__spoken.push(u.text); timer = setTimeout(() => u.onend && u.onend(), 150); },
  } });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechRecognition = class {
    start() { setTimeout(() => { this.onresult({ results: [[{ transcript: "y 40 gramos de nueces" }]] }); this.onend(); }, 50); }
  };
`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const mk = async (name: string, ip: string) => {
  const email = `${name}${stamp}@test.dev`;
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", name, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": ip } });
  // Voz y dictado del móvil, simulados: el navegador de pruebas no los tiene
  await ctx.addInitScript(MOCK);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(B + "/login");
  await page.fill("#email", email);
  await page.fill("#password", pw);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
  return { page, uid: psql(`select id from "User" where email='${email}'`) };
};
const { page, uid } = await mk("cocina", "10.88.0.1");
const other = await mk("vecina", "10.88.0.2");
const toast = (t: string | RegExp) => page.getByText(t).first().waitFor({ timeout: 10_000 });
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  if (h < 43.5) errors.push(`${what} mide ${h}px (< 44)`);
};
const axe = async (where: string) => {
  errors.push(...(await a11y(page, where)));
  await page.emulateMedia({ colorScheme: "dark" });
  errors.push(...(await a11y(page, `${where} (oscuro)`)));
  await page.emulateMedia({ colorScheme: "light" });
};

// Datos: un tema con su resumen, dos alimentos (uno con frutos de cáscara) y la alergia de la dueña
const tid = `tem${stamp}`;
const mid = `mod${stamp}`;
const summary = {
  topic: `Permisos ${stamp}`,
  levels: { safe: [{ title: "chmod", concepts: ["Cambia los permisos"], commands: [], tables: [], traps: ["777 abre todo"], mnemonics: [], errata: [], evidence: "chmod cambia" }], probable: [], extra: [] },
  tenMinutes: ["uno", "dos", "tres", "cuatro", "cinco"],
  selfTest: { questions: Array(10).fill("¿Qué es?"), practicals: ["a", "b"] },
  solutions: { questions: Array(10).fill("Eso"), practicals: ["a", "b"] },
};
psql(`insert into "StudyModule" (id,"userId",name,"updatedAt") values ('${mid}','${uid}','Sistemas',now())`);
psql(`insert into "StudyTopic" (id,"userId","moduleId",name) values ('${tid}','${uid}','${mid}','Permisos')`);
psql(`insert into "StudyTopicPack" (id,"userId","topicId",status,summary,"updatedAt") values ('pk${stamp}','${uid}','${tid}','READY','${JSON.stringify(summary)}'::jsonb,now())`);
for (const [id, name, allergens] of [
  [`ar${stamp}`, `Quinoa${stamp}`, "null"],
  [`nu${stamp}`, `Nueces${stamp}`, `'{"tags":["en:nuts"],"traces":[],"known":true}'`],
])
  psql(`insert into "FoodProduct" (id,name,"kcalPer100g","proteinPer100g","carbsPer100g","fatPer100g",source,"ownerId",allergens,"fetchedAt") values ('${id}','${name}',120,4,21,2,'own','${uid}',${allergens}::jsonb,now())`);
const put = await page.request.put(`${B}/api/nutrition/allergies`, { data: { items: [{ tag: "en:nuts", kind: "ALLERGY" }], other: [] }, headers: { origin: B } });
if (!put.ok()) errors.push(`no se pudo guardar la alergia (${put.status()})`);

// 1 · Escuchar y mapa mental
const summaryUrl = `${B}/study/modules/${mid}/topics/${tid}/summary`;
await page.goto(summaryUrl);
const listen = page.getByTestId("summary-listen");
await listen.getByRole("button", { name: "▶ Escuchar" }).click();
await page.getByTestId("listen-progress").getByText(/Frase [2-9]/).waitFor({ timeout: 8000 });
await minH(listen.getByRole("button", { name: "⏸ Pausar" }), "Pausar");
await listen.getByRole("button", { name: "⏸ Pausar" }).click();
const heard = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length);
await listen.getByRole("button", { name: "▶ Seguir" }).click();
await page.waitForFunction((n) => (window as unknown as { __spoken: string[] }).__spoken.length > n, heard);
await listen.getByRole("button", { name: "⏹ Parar" }).click();
await listen.getByRole("button", { name: "▶ Escuchar" }).waitFor();
const map = page.getByTestId("mind-map");
await map.locator("summary").first().click();
await map.getByText("Cae seguro").waitFor();
await map.getByText("chmod", { exact: true }).click();
await map.getByText("Cambia los permisos").waitFor();
await noOverflow("resumen con mapa");
await axe("resumen con mapa");
log("escuchar (pausa y seguir) y mapa mental");

// 2 · Comida descrita
await page.goto(`${B}/nutrition`);
await page.getByTestId("add-menu").click();
const dialog = page.getByRole("dialog");
await dialog.getByRole("button", { name: "Describir (voz o texto)" }).click();
await dialog.getByLabel("Qué has comido").fill(`150 g de Quinoa${stamp}`);
await dialog.getByRole("button", { name: "🎙 Dictar" }).click();
await page.waitForFunction(() => (document.querySelector('[aria-label="Qué has comido"]') as HTMLTextAreaElement).value.includes("nueces"));
await dialog.getByLabel("Qué has comido").fill(`150 g de Quinoa${stamp} y 40 gramos de Nueces${stamp}`);
await dialog.getByRole("button", { name: "Preparar borrador" }).click();
const review = dialog.getByRole("group", { name: "Alimentos descritos" });
await review.waitFor();
await review.getByTestId("allergen-warning").first().waitFor();
if (!(await review.innerText()).toLowerCase().includes("frutos")) errors.push("falta el aviso de frutos de cáscara en el borrador");
if (psql(`select count(*) from "Macros" where "userId"='${uid}'`) !== "0") errors.push("el borrador ha anotado sin confirmar");
await noOverflow("borrador de comida descrita");
await axe("borrador de comida descrita");
await review.getByRole("button", { name: "Anotar 2" }).click();
await toast("2 alimentos anotados");
if (psql(`select string_agg("quantityG"::int::text, ',' order by "quantityG") from "Macros" where "userId"='${uid}'`) !== "40,150") errors.push("no se han anotado los gramos revisados");
log("comida descrita: dictado, borrador con aviso y anotar solo al confirmar");

// 3 · Receta desde foto (sin IA local configurada en esta suite)
psql(`update "User" set "aiConsentAt"=now() where id='${uid}'`);
await page.goto(`${B}/nutrition/recipes`);
const fromPhoto = page.getByTestId("recipe-from-photo");
await fromPhoto.locator("summary").click();
await page.getByLabel("Elegir o hacer la foto").setInputFiles({ name: "receta.png", mimeType: "image/png", buffer: PNG });
await page.getByTestId("recipe-draft-notice").getByText(/IA local no está disponible/).waitFor({ timeout: 15_000 });
await noOverflow("receta desde foto");
await axe("receta desde foto");
log("receta desde foto: sin IA local lo dice y deja seguir a mano");

// 4 · Despensa y lista de la compra
psql(`insert into "Recipe" (id,"userId",name,servings,items) values ('rc${stamp}','${uid}','Cena',1,'[{"name":"Lentejas","grams":300,"kcal100":350,"protein100":24,"carbs100":60,"fat100":1},{"name":"Tomate","grams":100,"kcal100":20,"protein100":1,"carbs100":4,"fat100":0}]'::jsonb)`);
await page.goto(`${B}/nutrition/shopping`);
const pantry = page.getByTestId("pantry");
await pantry.locator("summary").click();
for (const [name, grams] of [["Lentejas", "100"], ["tomate", "500"]]) {
  await pantry.getByLabel("Qué hay en casa").fill(name);
  await pantry.getByLabel("Gramos que hay").fill(grams);
  await pantry.getByRole("button", { name: "Apuntar" }).click();
  await pantry.getByRole("button", { name: `Quitar ${name} de la despensa` }).waitFor();
}
const rec = await page.request.post(`${B}/api/nutrition/recipes/rc${stamp}/use`, { data: { as: "favorite", mealType: "DINNER" }, headers: { origin: B } });
if (!rec.ok()) errors.push(`no se pudo guardar la favorita (${rec.status()})`);
await page.reload();
await page.getByRole("button", { name: "Cena", exact: true }).click();
await page.getByRole("button", { name: "Añadir sus ingredientes" }).click();
await toast(/ya en casa: Tomate/);
const list = psql(`select string_agg(name || ':' || coalesce(qty,''), ',' order by name) from "ShoppingItem" where "userId"='${uid}'`);
if (list !== "Lentejas:200 g") errors.push(`lista tras descontar la despensa = «${list}» (se esperaba Lentejas:200 g)`);
await page.getByLabel("Lista de la compra").getByRole("checkbox").first().check();
await page.getByRole("button", { name: "Guardar lo comprado en la despensa" }).click();
await toast("1 cosas guardadas en la despensa");
if (psql(`select grams::int from "PantryItem" where "userId"='${uid}' and key='lentejas'`) !== "300") errors.push("lo comprado no se sumó a la despensa");
await page.getByTestId("pantry").locator("summary").click().catch(() => undefined);
await noOverflow("lista de la compra y despensa");
await axe("lista de la compra y despensa");
log("despensa: descuenta, avisa de lo cubierto y recibe lo comprado");

// 5 · Otra cuenta
await other.page.goto(summaryUrl);
if (await other.page.getByTestId("summary").count()) errors.push("otra cuenta ve el resumen ajeno");
await other.page.goto(`${B}/nutrition/shopping`);
if (!(await other.page.getByTestId("pantry").innerText()).includes("Despensa (0)")) errors.push("otra cuenta ve la despensa ajena");
const pid = psql(`select id from "PantryItem" where "userId"='${uid}' limit 1`);
const del = await other.page.request.delete(`${B}/api/nutrition/pantry/${pid}`, { headers: { origin: B } });
if (del.status() !== 404) errors.push(`borrar despensa ajena = ${del.status()} (404)`);
log("otra cuenta: ni el resumen ni la despensa");

await browser.close();
if (errors.length) {
  console.error("\nERRORES:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("\nOK cocina");
