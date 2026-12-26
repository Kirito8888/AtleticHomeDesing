// E2E de seguridad y privacidad (v1.1). Necesita la app arrancada con el
// registro CERRADO (ALLOW_REGISTRATION=false y al menos un usuario en la BD) y
// DATABASE_URL en el entorno (crea usuarios con `npm run user`).
//   BASE_URL=http://localhost:3000 npm run e2e:security
// Cada contexto del navegador simula una IP distinta con X-Forwarded-For.
// Necesita un servidor recién arrancado: los límites por IP viven en memoria y
// una segunda pasada contra el mismo proceso los encontraría ya gastados.
import { execFileSync } from "node:child_process";
import { generate } from "otplib";
import { chromium } from "playwright-core";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a) => console.log("✔", ...a);
const fail = (msg) => {
  throw new Error(msg);
};
const errors = [];
const run = Date.now();

/** Crea un usuario con el script de administración y devuelve su contraseña generada. */
function createUser(email) {
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "E2E", "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) fail(`no se pudo crear ${email}: ${out}`);
  return pw;
}
const adminCli = (...args) => execFileSync("npm", ["run", "-s", "user", "--", ...args], { encoding: "utf8" });

// TOTP: un código ya usado no vuelve a valer (anti-reutilización), así que para
// cada uso hay que esperar al siguiente periodo de 30 s.
let lastTotpStep = -1;
async function freshTotp(secret) {
  while (Math.floor(Date.now() / 30_000) <= lastTotpStep) await new Promise((r) => setTimeout(r, 500));
  lastTotpStep = Math.floor(Date.now() / 30_000);
  return generate({ secret });
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ipSeq = 1;
async function newPage() {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "es-ES",
    extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ipSeq++}` },
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/404/.test(m.text()) && !(/\/settings/.test(page.url()) && /403/.test(m.text()))) errors.push(`console ${page.url()}: ${m.text()}`);
  });
  return page;
}
const go = (page, path) => page.goto(B + path, { waitUntil: "load" });
async function login(page, email, password) {
  await go(page, "/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}
// p[role=alert]: el error del formulario (el anunciador de rutas de Next también es role=alert).
const alertText = (page) => page.locator("p[role=alert]").first().textContent({ timeout: 10000 });

// 1. Registro cerrado
{
  const page = await newPage();
  await go(page, "/register");
  await page.getByText("Registro cerrado").waitFor();
  await go(page, "/login");
  if (await page.getByRole("link", { name: "Regístrate" }).count()) fail("el login enlaza a un registro cerrado");
  const res = await page.request.post(B + "/api/auth/register", {
    data: { name: "X", email: `x${run}@test.dev`, password: "contraseña-larga-1", terms: true },
  });
  if (res.status() !== 403) fail(`registro por API debería dar 403, dio ${res.status()}`);
  const csp = (await page.request.get(B + "/login")).headers()["content-security-policy"] ?? "";
  if (!/script-src 'self' 'nonce-/.test(csp)) fail(`CSP sin nonce: ${csp}`);
  log("registro cerrado (página, enlace y API) y CSP con nonce");
}

// 1a. v3.14 · Sin JavaScript (o si no ha cargado), entrar nunca pone la contraseña en la URL
{
  const ctx = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ipSeq++}` } });
  const page = await ctx.newPage();
  await page.goto(B + "/login");
  await page.fill("#email", "nadie@test.dev");
  await page.fill("#password", "secreto-de-prueba");
  await page.click("button[type=submit]");
  await page.waitForLoadState("load");
  if (/secreto|nadie/.test(page.url())) fail("sin JavaScript, la contraseña viaja en la URL");
  await ctx.close();
  log("sin JavaScript la contraseña no acaba en la URL");
}

// 1b. v1.9 · Con el registro cerrado, solo con invitación (un solo uso), aceptando las condiciones;
//     una cuenta suspendida no puede entrar y pierde la sesión
{
  const email = `inv${run}@test.dev`;
  const link = adminCli("invite", email, "--days", "1").match(/(\/register\?invite=[A-Za-z0-9_-]{43})/)?.[1];
  if (!link) fail("npm run user -- invite no devolvió el enlace");
  const page = await newPage();
  await go(page, link);
  await page.getByText("Tienes una invitación para usar Atlenza").waitFor();
  if ((await page.inputValue("#email")) !== email) fail("la invitación no fija el email");
  await page.fill("#name", "Invitada");
  await page.fill("#password", "contraseña-larga-1");
  await page.check("input[name=terms]");
  await Promise.all([page.waitForURL(/\/settings\?welcome=1/), page.click("button[type=submit]")]);
  const again = await newPage();
  await go(again, link);
  await again.getByText("Invitación no válida").waitFor();
  adminCli("suspend", email);
  await go(page, "/training");
  if (!/\/login/.test(page.url())) fail("la sesión de una cuenta suspendida sigue abierta");
  await login(again, email, "contraseña-larga-1");
  if (!/suspendida/.test(await alertText(again))) fail("una cuenta suspendida pudo entrar");
  adminCli("reactivate", email);
  log("invitación de un solo uso con el registro cerrado, condiciones aceptadas y cuenta suspendida sin acceso");
}

// 2. Límite por IP: 10 intentos / 15 min, aunque cada uno use un email distinto
{
  // El límite es de ventana fija alineada al reloj (LIMITS.login.windowMs = 15 min: cortes en :00/:15/:30/:45).
  // Si las 11 peticiones cruzaran un corte, el contador volvería a 0 y el intento 11 no se limitaría.
  const WINDOW_MS = 15 * 60_000;
  const left = WINDOW_MS - (Date.now() % WINDOW_MS);
  if (left < 60_000) await new Promise((r) => setTimeout(r, left + 1000));
  const page = await newPage();
  for (let i = 0; i < 10; i++) {
    await login(page, `nadie${i}-${run}@test.dev`, "x");
    { const t = await alertText(page); if (!/incorrectos/.test(t)) fail(`intento ${i + 1}: mensaje inesperado: ${t}`); }
  }
  await login(page, `nadie-${run}@test.dev`, "x");
  if (!/Demasiados intentos/.test(await alertText(page))) fail("el intento 11 desde la misma IP no se limitó");
  log("límite por IP tras 10 intentos");
}

// 3. Sin bloqueo de cuentas ajenas (bloque 6): fallar desde varias IP no cierra la cuenta; una sola IP que falla, sí se frena
const lockEmail = `lock${run}@test.dev`;
{
  const pw = createUser(lockEmail);
  // 5 fallos, cada uno desde una IP distinta (un contexto de navegador = una IP)
  for (let i = 0; i < 5; i++) {
    const p = await newPage();
    await login(p, lockEmail, "mala-contraseña");
    if (!/incorrectos/.test(await alertText(p))) fail(`fallo ${i + 1} desde otra IP: mensaje inesperado`);
  }
  // La dueña entra desde una IP nueva (con el retraso progresivo, pero sin bloqueo)
  const owner = await newPage();
  await login(owner, lockEmail, pw);
  await owner.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  // Una sola IP que falla 5 veces queda frenada, aunque acierte después; otra IP no lo nota
  const noisy = await newPage();
  for (let i = 0; i < 5; i++) {
    await login(noisy, lockEmail, "mala-contraseña");
    await alertText(noisy);
  }
  await login(noisy, lockEmail, pw);
  if (!/Demasiados intentos/.test(await alertText(noisy))) fail("la IP con 5 fallos no se frenó");
  // Un email inexistente se comporta igual (no revela si hay cuenta)
  const ghost = `fantasma${run}@test.dev`;
  const g = await newPage();
  for (let i = 0; i < 5; i++) {
    await login(g, ghost, "x");
    if (!/incorrectos/.test(await alertText(g))) fail("email inexistente: mensaje distinto");
  }
  await login(g, ghost, "x");
  if (!/Demasiados intentos/.test(await alertText(g))) fail("el email inexistente no se frenó igual que el real");
  adminCli("unlock", lockEmail);
  const other = await newPage();
  await login(other, lockEmail, pw);
  await other.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  log("5 fallos desde 5 IP no bloquean la cuenta; una IP ruidosa se frena; el email inexistente es indistinguible; unlock sigue operativo");
}

// 3b. Registro por API (bloque 6): el rol no se elige, hacen falta las condiciones y un Origin ajeno se rechaza
{
  const page = await newPage();
  const cross = await page.request.post(B + "/api/auth/register", {
    headers: { origin: "http://otro.invalid" },
    data: { name: "X", email: `y${run}@test.dev`, password: "contraseña-larga-1", terms: true, role: "COACH" },
  });
  if (cross.status() !== 403) fail(`POST con Origin ajeno debería dar 403, dio ${cross.status()}`);
  const noTerms = await page.request.post(B + "/api/auth/register", {
    data: { name: "X", email: `z${run}@test.dev`, password: "contraseña-larga-1" },
  });
  if (noTerms.status() === 201 || noTerms.status() === 202) fail("registro por API sin aceptar condiciones");
  log("registro por API: sin condiciones no entra y un Origin ajeno se rechaza");
}

// 4. Cambio de contraseña: expulsa la otra sesión abierta
const email = `sec${run}@test.dev`;
let password = createUser(email);
const a = await newPage();
const b = await newPage();
for (const p of [a, b]) {
  await login(p, email, password);
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
}
// El service worker guarda el HTML de las páginas visitadas (también las privadas).
const cachedPage = (p, path) =>
  p.evaluate(async (path) => Boolean(await caches.match(path)), path);
await b.evaluate(() => navigator.serviceWorker.ready.then(() => true));
await go(b, "/finance");
await b.waitForFunction(async () => Boolean(await caches.match("/finance")), null, { timeout: 10000 });
{
  await go(a, "/settings");
  await a.fill("#pw-current", password);
  password = "nueva-contraseña-2026";
  await a.fill("#pw-new", password);
  await a.fill("#pw-confirm", password);
  await a.getByRole("button", { name: "Cambiar contraseña" }).click();
  await a.waitForURL(/\/login/);
  await go(b, "/training");
  if (!/\/login/.test(b.url())) fail("la otra sesión sigue abierta tras cambiar la contraseña");
  // Sondeo propio: un waitForFunction se rompe si la página navega (redirección al login) y antes
  // se ocultaba con catch, con lo que la comprobación podía adelantarse a la purga
  for (let t = 0; t < 40 && (await cachedPage(b, "/finance").catch(() => true)); t++) await b.waitForTimeout(250);
  if (await cachedPage(b, "/finance")) fail("la caché del service worker conserva /finance tras revocar la sesión");
  if (!(await cachedPage(b, "/offline"))) fail("se borró también la página /offline");
  await login(a, email, password);
  await a.waitForURL((u) => !u.pathname.startsWith("/login"));
  log("cambio de contraseña cierra todas las sesiones y vacía la caché de páginas privadas");
}

// 5. Consentimiento IA (sin consentimiento → 403 antes de llamar a Gemini)
{
  const r = await a.request.put(B + "/api/account/ai-consent", { data: { enabled: false } });
  if (!r.ok()) fail("no se pudo desactivar el consentimiento");
  const chat = await a.request.post(B + "/api/ai/study/chat", { data: { question: "¿Qué es la fuerza?" } });
  if (![403, 503].includes(chat.status())) fail(`IA sin consentimiento respondió ${chat.status()}`);
  const on = await (await a.request.put(B + "/api/account/ai-consent", { data: { enabled: true } })).json();
  if (!on.enabled) fail("no se pudo activar el consentimiento");
  log("IA bloqueada sin consentimiento; interruptor operativo");
  // Push: solo endpoints de servicios de push reales (el servidor les hace POST: anti-SSRF)
  const keys = { p256dh: "B".repeat(87), auth: "A".repeat(22) };
  const evil = await a.request.post(B + "/api/push/subscription", { data: { endpoint: "https://169.254.169.254/latest/meta-data", keys } });
  if (evil.status() !== 400) fail(`se aceptó un endpoint de push arbitrario (${evil.status()})`);
  const good = await a.request.post(B + "/api/push/subscription", { data: { endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${run}`, keys } });
  if (![201, 503].includes(good.status())) fail(`no se aceptó un endpoint de FCM (${good.status()})`);
  log("push: endpoints arbitrarios rechazados (anti-SSRF)");
}

// 6. Editar una sesión y repetir la última de fuerza
{
  const ex = await (await a.request.get(B + "/api/training/exercises")).json();
  const squat = ex.find((e) => /Sentadilla trasera/.test(e.name));
  const created = await (
    await a.request.post(B + "/api/training/sessions", {
      data: {
        date: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }),
        type: "STRENGTH",
        discipline: "STRENGTH",
        status: "COMPLETED",
        durationSec: 3600,
        sessionRpe: 7,
        strength: { sets: [{ exerciseId: squat.id, reps: 5, weightKg: 100, isWarmup: false }] },
      },
    })
  ).json();
  await go(a, `/training/${created.id}/edit`);
  await a.fill("#title", "Sesión editada E2E");
  await a.fill("#minutes", "90");
  await a.getByRole("button", { name: "Guardar cambios" }).click();
  await a.waitForURL(new RegExp(`/training/${created.id}$`));
  await a.getByRole("heading", { name: "Sesión editada E2E" }).waitFor();
  const after = await (await a.request.get(B + `/api/training/sessions/${created.id}`)).json();
  if (after.durationSec !== 5400 || after.strength.sets.length !== 1) fail("la edición no se guardó bien");
  if (!(after.tss > created.tss)) fail(`el TSS no se recalculó (${created.tss} → ${after.tss})`);
  await go(a, "/training/new?repeat=strength");
  await a.getByText(/Copia de la sesión de fuerza/).waitFor();
  log(`sesión editada (TSS ${created.tss} → ${after.tss}) y "repetir última fuerza" precarga`);
}

// 7a. Verificación en dos pasos (TOTP + códigos de recuperación + anti-reutilización)
{
  await go(a, "/settings");
  await a.fill("#totp-pw", password);
  await a.getByRole("button", { name: "Configurar verificación en dos pasos" }).click();
  await a.getByRole("img", { name: /Código QR/ }).waitFor();
  const secret = (await a.locator("code.break-all").textContent()).trim();
  await a.fill("#totp-confirm", await freshTotp(secret));
  await a.getByRole("button", { name: "Activar", exact: true }).click();
  const codesList = a.getByRole("list", { name: "Códigos de recuperación" });
  await codesList.waitFor({ timeout: 10000 }).catch(async () => {
    fail(`no aparecieron los códigos de recuperación: ${await a.locator("[data-sonner-toast]").allTextContents()}`);
  });
  const codes = (await a.getByRole("list", { name: "Códigos de recuperación" }).locator("li").allTextContents()).map((c) => c.trim());
  if (codes.length !== 10) fail(`se esperaban 10 códigos de recuperación, hay ${codes.length}`);
  await a.getByRole("button", { name: "Ya los he guardado" }).click();
  await a.getByText(/Activada desde el/).waitFor();

  // Login: contraseña correcta → pide código; código erróneo → rechazado; código bueno → entra
  const c = await newPage();
  await login(c, email, password);
  await c.locator("#code").waitFor();
  await c.fill("#code", "000000");
  await c.click("button[type=submit]");
  if (!/Código incorrecto/.test(await alertText(c))) fail("un código TOTP erróneo no se rechazó");
  const code = await freshTotp(secret);
  await c.fill("#code", code);
  await c.click("button[type=submit]");
  await c.waitForURL((u) => !u.pathname.startsWith("/login"));

  // El mismo código no vale dos veces (aunque siga dentro de su ventana de 30 s)
  const d = await newPage();
  await login(d, email, password);
  await d.fill("#code", code);
  await d.click("button[type=submit]");
  if (!/Código incorrecto/.test(await alertText(d))) fail("se aceptó un código TOTP reutilizado");

  // Código de recuperación: vale una vez
  await d.fill("#code", codes[0].toLowerCase());
  await d.click("button[type=submit]");
  await d.waitForURL((u) => !u.pathname.startsWith("/login"));
  const e = await newPage();
  await login(e, email, password);
  await e.fill("#code", codes[0]);
  await e.click("button[type=submit]");
  if (!/Código incorrecto/.test(await alertText(e))) fail("se aceptó un código de recuperación ya usado");

  // Registro de actividad visible
  await go(a, "/settings");
  for (const t of ["Verificación en dos pasos activada", "Código de recuperación usado", "Intento de inicio de sesión fallido"]) {
    if (!(await a.getByText(t).count())) fail(`falta "${t}" en la actividad reciente`);
  }

  // Cambiar el email con 2FA: contraseña + código. Mismo mensaje si falla la contraseña, el código o falta el código
  execFileSync("psql", [process.env.DATABASE_URL.replace(/\?.*/, ""), "-qc", 'truncate "RateLimitHit"'], { stdio: "ignore" }); // los cubos de contraseña/2FA ya se gastaron antes
  const email2 = `chg-${email}`;
  const tryChange = async (pw, code) => {
    await go(a, "/settings");
    await a.fill("#email-new", email2);
    await a.fill("#email-pw", pw);
    await a.fill("#email-code", code);
    await a.getByRole("button", { name: "Cambiar email", exact: true }).click();
    await a.waitForTimeout(800);
    return (await a.locator("[data-sonner-toast]").allTextContents()).join(" | ");
  };
  const msgs = [await tryChange(password, ""), await tryChange(password, "000000"), await tryChange("contraseña-mal", codes[2])];
  for (const m of msgs) if (!m.includes("No se pudo confirmar tu identidad")) fail(`cambio de email con 2FA incompleto sin el mensaje único: ${m}`);
  if (/\/login/.test(a.url())) fail("un cambio de email rechazado cerró la sesión");
  await tryChange(password, codes[2]); // código de recuperación válido: cambia y cierra sesiones
  await a.waitForURL(/\/login/, { timeout: 10000 }).catch(() => fail("el cambio de email con 2FA correcto no cerró la sesión"));

  // Recuperación por terminal: desactiva el 2FA y cierra las sesiones
  adminCli("disable-2fa", email2);
  await go(a, "/settings");
  if (!/\/login/.test(a.url())) fail("disable-2fa debía cerrar las sesiones abiertas");
  await login(a, email2, password);
  await a.waitForURL((u) => !u.pathname.startsWith("/login")); // ya sin código
  // Sin 2FA basta la contraseña: vuelve al email original
  await go(a, "/settings");
  await a.fill("#email-new", email);
  await a.fill("#email-pw", password);
  await a.getByRole("button", { name: "Cambiar email", exact: true }).click();
  await a.waitForURL(/\/login/, { timeout: 10000 }).catch(() => fail("sin 2FA el cambio de email solo con contraseña no funcionó"));
  await login(a, email, password);
  await a.waitForURL((u) => !u.pathname.startsWith("/login"));
  log("2FA: QR, código, rechazo de erróneos y reutilizados, recuperación de un solo uso, auditoría y disable-2fa");
}

// 7b. Permisos granulares del coach
{
  const coachEmail = `coach${run}@test.dev`;
  const coachPw = createUser(coachEmail);
  adminCli("set-role", coachEmail, "COACH");
  const coach = await newPage();
  await login(coach, coachEmail, coachPw);
  await coach.waitForURL((u) => !u.pathname.startsWith("/login"));
  const inv = await coach.request.post(B + "/api/coach/links", { data: { athleteEmail: email } });
  if (!inv.ok()) fail(`invitación del coach falló: ${inv.status()}`);
  const link = (await (await a.request.get(B + "/api/coach/links")).json()).asAthlete?.[0] ?? (await inv.json());
  const athleteId = link.athleteId;
  const ok = await a.request.patch(B + `/api/coach/links/${link.id}`, { data: { status: "ACTIVE" } });
  if (!ok.ok()) fail("el atleta no pudo aceptar el vínculo");

  // Art. 9 RGPD: un vínculo nuevo no trae «Recuperación y lesiones»; la atleta lo activa de forma expresa
  if ((await coach.request.get(B + `/api/recovery?athleteId=${athleteId}`)).status() !== 403) fail("un vínculo nuevo no debe dar recuperación sin consentimiento");
  if ((await coach.request.get(B + `/api/training/pmc?athleteId=${athleteId}`)).status() !== 200) fail("el vínculo nuevo debía dar la carga");
  await go(a, "/settings");
  await a.getByRole("switch", { name: /Recuperación y lesiones/ }).click();
  await a.getByRole("button", { name: "Activar" }).click();
  await a.getByText("Permisos actualizados").first().waitFor();
  if ((await coach.request.get(B + `/api/recovery?athleteId=${athleteId}`)).status() !== 200) fail("con el consentimiento expreso el coach debía ver recuperación");
  if ((await (await a.request.get(B + "/api/coach/recovery-consent")).json()).pending !== false) fail("tras activarlo no debe quedar nada pendiente de confirmar");
  await go(a, "/settings");
  await a.getByRole("switch", { name: /Recuperación y lesiones/ }).click();
  await a.getByText("Permisos actualizados").first().waitFor();
  if ((await coach.request.get(B + `/api/recovery?athleteId=${athleteId}`)).status() !== 403) fail("sin el permiso RECOVERY el coach sigue viendo la recuperación");
  if ((await coach.request.get(B + `/api/training/pmc?athleteId=${athleteId}`)).status() !== 200) fail("quitar RECOVERY no debía afectar a la carga");
  const otherCoachScope = await a.request.patch(B + `/api/coach/links/${link.id}`, { data: { scopes: ["LOAD"] } });
  if (!otherCoachScope.ok()) fail("el atleta no pudo cambiar los permisos por API");
  const coachTry = await coach.request.patch(B + `/api/coach/links/${link.id}`, { data: { scopes: ["LOAD", "RECOVERY"] } });
  if (coachTry.status() !== 403) fail("el coach no debe poder ampliarse los permisos");
  log("permisos del coach por ámbito: recuperación bloqueada, carga permitida, el coach no puede cambiarlos");
}

// 7c. v3.13 E10 · Con el registro CERRADO, el enlace de una entrenadora crea solo la cuenta de su ficha, una vez y siempre ATHLETE
{
  const coachEmail = `ficha${run}@test.dev`;
  const pw = createUser(coachEmail);
  adminCli("set-role", coachEmail, "COACH");
  const coach = await newPage();
  await login(coach, coachEmail, pw);
  await coach.waitForURL((u) => !u.pathname.startsWith("/login"));
  const { id: userId } = await (await coach.request.post(B + "/api/coach/athletes", { data: { alias: "Seg E10", category: "Sub-20", consent: true } })).json();
  const claim = async () => (await (await coach.request.post(B + `/api/coach/athletes/${userId}/claim`, { data: { days: 1 } })).json()).url.match(/\/reclamar#[A-Za-z0-9_-]{43}$/)[0];
  const old = await claim();
  const link = await claim();
  const bad = async (path, what) => {
    const p = await newPage();
    const urls = [];
    p.on("request", (r) => urls.push(r.url()));
    await go(p, path);
    if (!/no es válido/.test(await p.getByTestId("claim-invalid").innerText())) fail(`${what}: el enlace se acepta`);
    if (urls.some((u) => /[A-Za-z0-9_-]{43}$/.test(new URL(u).search))) fail(`${what}: el token viaja en una URL`);
  };
  await bad(`/reclamar#${"A".repeat(43)}`, "enlace inventado");
  await bad(old, "enlace sustituido por otro");
  // Un token de invitación para reclamar no abre el registro normal
  const reg = await newPage();
  await go(reg, `/register?invite=${link.split("#")[1]}`);
  await reg.getByText("Invitación no válida").waitFor();
  const p = await newPage();
  await go(p, link);
  await p.getByTestId("claim-form").waitFor();
  const claimed = `reclamada${run}@test.dev`;
  await p.fill("#name", "Reclamada");
  await p.fill("#email", coachEmail); // ocupado: error neutro, sin gastar el enlace
  await p.fill("#password", "contraseña-larga-1");
  await p.fill("#birthDate", "2004-04-04");
  await p.check("input[name=terms]");
  await p.getByRole("button", { name: "Crear mi cuenta" }).click();
  const msg = await p.getByTestId("claim-error").innerText();
  if (/ya existe|ya tiene|registrad/i.test(msg)) fail("el error revela que el email tiene cuenta");
  await p.fill("#email", claimed);
  await Promise.all([p.waitForURL(/\/settings\?welcome=1/), p.getByRole("button", { name: "Crear mi cuenta" }).click()]);
  if (!new RegExp(`${claimed}.*ATHLETE`).test(adminCli("list"))) fail("la cuenta reclamada no es ATHLETE");
  await bad(link, "enlace gastado");
  // Fuerza bruta contra el enlace: el cubo por IP corta antes de 31 intentos
  const brute = await newPage();
  let cut = false;
  for (let i = 0; i < 32 && !cut; i++) {
    await brute.goto(B + `/reclamar?i=${i}#${"B".repeat(43)}`, { waitUntil: "load" });
    cut = /Demasiados intentos/.test(await brute.getByTestId("claim-invalid").innerText());
  }
  if (!cut) fail("sin límite de intentos por IP al abrir enlaces para reclamar");
  log("reclamar una ficha con el registro cerrado: un uso, sustituido, inventado, email ocupado, rol fijo y límite por IP");
}

// 7. Exportaciones
{
  const res = await a.request.get(B + "/api/account/export");
  const text = await res.text();
  if (!res.ok() || !text.includes(email) || /passwordHash|scrypt\$|totpSecret|recoveryCode|"v1:/.test(text)) fail("exportación JSON incorrecta (o con secretos)");
  const csv = await a.request.get(B + "/api/export/training");
  const body = await csv.text();
  if (!body.startsWith("﻿fecha;tipo") || !body.includes("Sesión editada E2E")) fail("CSV de entrenos incorrecto");
  log("exportación JSON sin hash y CSV de entrenos");
}

// 8. Borrar cuenta
{
  execFileSync("psql", [process.env.DATABASE_URL.replace(/\?.*/, ""), "-qc", 'truncate "RateLimitHit"'], { stdio: "ignore" }); // el cubo de contraseña lo gastó el cambio de email
  await go(a, "/settings");
  await a.fill("#del-pw", password);
  await a.fill("#del-confirm", "ELIMINAR");
  await a.getByRole("button", { name: "Eliminar mi cuenta" }).click();
  await a.waitForURL(/\/login/);
  const c = await newPage();
  await login(c, email, password);
  if (!/incorrectos/.test(await alertText(c))) fail("la cuenta borrada sigue pudiendo entrar");
  if (adminCli("list").includes(email)) fail("el usuario sigue en la BD");
  log("cuenta eliminada con todos sus datos");
}

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Seguridad: todo correcto, sin errores de consola (CSP incluida)");
