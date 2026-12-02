// E2E del Bloque NC1B de v3.4 (alimentos de laboratorio CIQUAL/USDA) en un móvil de 390 px (build de producción y DATABASE_URL).
//   BASE_URL=http://localhost:3000 npm run e2e:referencia
// Con el fixture sintético (cifras inventadas, nada de datos reales):
// 1) el script importa dos veces y la segunda no cambia nada · 2) administración: «Traducir nombres con la IA local» (simulada),
// editar y aceptar un borrador · 3) la búsqueda enseña primero el genérico de laboratorio, con insignia; el de OFF, sin ella ·
// 4) la ficha lleva «Fuente: ANSES-CIQUAL 2020» y el nombre original; USDA con hidratos netos · 5) /legal/aviso con la atribución.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const mk = async (ip: string) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  return page;
};
const noOverflow = async (page: Awaited<ReturnType<typeof mk>>, where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<Awaited<ReturnType<typeof mk>>["locator"]>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  if (h < 44) errors.push(`${what} mide ${h}px (< 44)`);
};

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const stamp = Date.now();
const newUser = (email: string, role: string) => {
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Referencia", "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  return pw;
};
const login = async (page: Awaited<ReturnType<typeof mk>>, email: string, pw: string) => {
  await page.goto(B + "/login");
  await page.fill("#email", email);
  await page.fill("#password", pw);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
};

// 1 · Importar el fixture dos veces (la segunda, sin cambios)
psql(`delete from "FoodProduct" where source in ('ciqual','usda')`);
const fx = (d: string) => fileURLToPath(new URL(`../src/lib/nutrition/reference/__fixtures__/${d}`, import.meta.url));
const imp = () => execFileSync("npx", ["tsx", "scripts/nutrition/import-reference.mts", "--ciqual", fx("ciqual"), "--usda-foundation", "-", "--usda-sr", fx("usda")], { encoding: "utf8" });
const first = imp();
if (!/3 nuevos/.test(first)) errors.push(`importación: la primera pasada no crea 3+3 (${first.slice(-300)})`);
const second = imp();
if ((second.match(/3 sin cambios/g) ?? []).length !== 2) errors.push(`importación: la segunda pasada cambia algo (${second.slice(-300)})`);
if (psql(`select count(*) from "FoodProduct" where source in ('ciqual','usda') and ("ownerId" is not null or barcode is not null)`) !== "0") errors.push("importación: hay alimentos de laboratorio con dueña o código");
log("importación idempotente");

// Catálogo de OFF con la misma palabra (≥ 8 resultados para que la búsqueda no salga a la red)
const tok = `refok${stamp}`;
for (let i = 0; i < 8; i++) psql(`insert into "FoodProduct" (id, barcode, name, brand, "kcalPer100g", source, "fetchedAt") values ('ref${stamp}${i}', '96${String(stamp).slice(-9)}${i}', 'Arroz marca ${tok} ${i}', 'Marca', ${300 + i}, 'openfoodfacts', now())`);

// 2 · Administración: traducir, editar y aceptar
const adminEmail = `refadmin${stamp}@test.dev`;
const admin = await mk("198.51.100.185");
await login(admin, adminEmail, newUser(adminEmail, "ADMIN"));
psql(`update "User" set "totpEnabledAt" = now() where email='${adminEmail}'`); // la administración exige un segundo factor
await admin.goto(B + "/admin");
await admin.getByRole("list", { name: "Fuentes de laboratorio" }).waitFor({ timeout: 10000 }).catch(() => errors.push("admin: no sale el estado de las fuentes"));
const states = (await admin.getByRole("list", { name: "Fuentes de laboratorio" }).innerText()).replace(/\s+/g, " ");
if (!/ANSES-CIQUAL/.test(states) || !/USDA FoodData Central/.test(states)) errors.push(`admin: fuentes «${states}»`);
const translate = admin.getByRole("button", { name: "Traducir nombres con la IA local" });
await minH(translate, "«Traducir nombres»");
await translate.click();
await admin.getByRole("list", { name: "Nombres por revisar" }).waitFor({ timeout: 10000 }).catch(() => errors.push("admin: no salen los borradores tras traducir"));
const row = admin.getByRole("listitem").filter({ hasText: "Original: Rice, white, cooked" });
const input = row.getByLabel("Nombre en español de Rice, white, cooked");
if ((await input.inputValue()) !== "Arroz, blanco, cocido") errors.push(`admin: borrador «${await input.inputValue()}»`);
await input.fill("Arroz blanco cocido");
await minH(row.getByRole("button", { name: "Aceptar" }), "«Aceptar»");
await row.getByRole("button", { name: "Aceptar" }).click();
await admin.getByText("Original: Rice, white, cooked").waitFor({ state: "detached", timeout: 8000 }).catch(() => errors.push("admin: el borrador aceptado sigue en la lista"));
const st = psql(`select name || '|' || "nameStatus" || '|' || "originalName" from "FoodProduct" where source='ciqual' and "sourceRef"='90001'`);
if (st !== "Arroz blanco cocido|reviewed|Rice, white, cooked") errors.push(`BD: nombre revisado «${st}»`);
await noOverflow(admin, "admin");
errors.push(...(await a11y(admin, "administración · alimentos de laboratorio")));
log("traducción como borrador y revisión");

// 3 · La búsqueda: primero los de laboratorio, con insignia; OFF sin ella
const email = `refatl${stamp}@test.dev`;
const page = await mk("198.51.100.186");
await login(page, email, newUser(email, "ATHLETE"));
await page.goto(B + "/nutrition");
await page.getByTestId("add-menu").click();
await page.getByRole("button", { name: "Alimento" }).click();
await page.getByRole("tab", { name: "Buscar" }).click();
await page.getByLabel("Buscar alimento").fill("arroz");
const items = page.getByRole("dialog").getByRole("listitem");
await items.first().waitFor({ timeout: 8000 });
const top = await items.first().innerText();
if (!/Arroz blanco cocido/.test(top) || !/Datos de laboratorio/.test(top)) errors.push(`búsqueda: el primero no es el genérico de laboratorio («${top.replace(/\s+/g, " ")}»)`);
const offRow = items.filter({ hasText: `Arroz marca ${tok}` }).first();
await offRow.waitFor();
if (/Datos de laboratorio/.test(await offRow.innerText())) errors.push("búsqueda: un producto de OFF lleva la insignia de laboratorio");
const badges = await page.getByRole("dialog").getByText("Datos de laboratorio").count();
if (badges !== 2) errors.push(`búsqueda: ${badges} insignias (se esperaba 2: CIQUAL y USDA; ni OFF ni propios)`);
await minH(items.first().getByRole("button"), "resultado de la búsqueda");
await noOverflow(page, "búsqueda");
log("laboratorio primero, con insignia; OFF sin ella");

// 4 · Ficha con atribución y nombre original; anotar
await items.first().getByRole("button").click();
const src = page.getByTestId("lab-source");
await src.waitFor({ timeout: 5000 });
const txt = (await src.innerText()).replace(/\s+/g, " ");
if (!/Datos de laboratorio/.test(txt) || !/Fuente: ANSES-CIQUAL 2020/.test(txt) || !/Nombre original: Rice, white, cooked/.test(txt)) errors.push(`ficha: atribución «${txt}»`);
if (/traducido automáticamente/.test(txt)) errors.push("ficha: un nombre revisado dice «traducido automáticamente»");
errors.push(...(await a11y(page, "ficha de un alimento de laboratorio")));
await page.getByRole("button", { name: "Añadir", exact: true }).click();
await page.getByRole("dialog").waitFor({ state: "hidden" });
// USDA: nombre en borrador (traducido) y hidratos netos
await page.getByTestId("add-menu").click();
await page.getByRole("button", { name: "Alimento" }).click();
await page.getByRole("tab", { name: "Buscar" }).click();
await page.getByLabel("Buscar alimento").fill("long-grain");
await page.getByRole("dialog").getByRole("listitem").filter({ hasText: "long-grain" }).first().getByRole("button").click();
const usda = (await page.getByTestId("lab-source").innerText()).replace(/\s+/g, " ");
if (!/Fuente: USDA FoodData Central \(SR Legacy\)/.test(usda) || !/traducido automáticamente/.test(usda)) errors.push(`ficha USDA: «${usda}»`);
await page.getByRole("button", { name: "Añadir", exact: true }).click();
await page.getByRole("dialog").waitFor({ state: "hidden" });
const uid = psql(`select id from "User" where email='${email}'`);
const snap = psql(`select string_agg(round("carbsG"::numeric, 2)::text || '/' || coalesce(nutrients->>'fiber', 'null'), ',' order by "carbsG") from "Macros" where "userId"='${uid}'`);
if (snap !== "27.80/0.4,28.20/0.4") errors.push(`BD: tomas «${snap}» (se esperaba 27.80/0.4,28.20/0.4: netos USDA y disponibles CIQUAL)`);
log("ficha con atribución, nombre original y datos guardados");

// 5 · Atribución en /legal/aviso (pública)
const pub = await mk("198.51.100.187");
await pub.goto(B + "/legal/aviso");
const legal = await pub.locator("article").innerText();
for (const s of ["ANSES-CIQUAL", "Etalab 2.0", "FoodData Central", "CC0", "Open Food Facts"]) if (!legal.includes(s)) errors.push(`/legal/aviso: falta «${s}»`);
await noOverflow(pub, "aviso legal");
errors.push(...(await a11y(pub, "aviso legal")));
log("atribución en /legal/aviso");

psql(`delete from "Macros" where "userId"='${uid}'`);
psql(`delete from "FoodProduct" where id like 'ref${stamp}%' or source in ('ciqual','usda')`);
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK referencia");
