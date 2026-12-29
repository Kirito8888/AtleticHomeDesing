// E2E de la v1.9 en un móvil de 390 px (app con ALLOW_REGISTRATION=true, LIFEOS_FAKE_AI=1 y
// AI_LOCAL_BASE_URLS=http://127.0.0.1:39999/v1, donde esta suite levanta una IA simulada;
// necesita DATABASE_URL para crear cuentas con `npm run user`).
//   BASE_URL=http://localhost:3000 npm run e2e:v19
// El registro con invitación y el registro cerrado se prueban en security.mjs (con ALLOW_REGISTRATION=false).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

import { chromium, type Page } from "playwright-core";

import { a11y } from "./a11y.mjs";

const out = process.env.SHOTS_DIR ?? "e2e/screenshots";
mkdirSync(out, { recursive: true });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ipSeq = 190;
const newPage = async () => {
  // IP propia por contexto (X-Forwarded-For): las suites anteriores agotan los límites por IP
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ipSeq++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !/40[0134]|422/.test(m.text())) errors.push(`console ${p.url()}: ${m.text()}`);
  });
  p.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return p;
};
const go = async (p: Page, u: string) => {
  await p.goto(B + u, { waitUntil: "load" });
  await p.waitForTimeout(300);
};
const checkA11y = async (p: Page, where: string) => errors.push(...(await a11y(p, where)));
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/v19-${n}.png`, fullPage: true });

const user = (...a: string[]) => execFileSync("npm", ["run", "-s", "user", "--", ...a], { encoding: "utf8" });
const newUser = (email: string, role = "ATHLETE", terms = true) => {
  const pw = user("create", email, "--name", "Amiga", "--role", role, ...(terms ? ["--accept-terms"] : [])).match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error(`no se pudo crear ${email}`);
  return pw;
};
const login = async (p: Page, email: string, pw: string) => {
  await go(p, "/login");
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login")), p.click("button[type=submit]")]);
};
// La administración exige 2FA o una llave de acceso → llave con autenticador virtual
const addPasskey = async (p: Page) => {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await go(p, "/settings");
  await p.getByLabel("Nombre de la llave").fill("Llave de administración");
  await p.getByRole("button", { name: "Añadir llave" }).click();
  await p.getByLabel("Mis llaves de acceso").getByText("Llave de administración").waitFor();
};
// v3.0 · C · pie de autoría: visible a 390 px, enlace a /legal/aviso, ≥ 44 px, sin scroll horizontal y con teclado
const checkAuthorshipFooter = async (p: Page, where: string) => {
  await p.setViewportSize({ width: 390, height: 844 });
  const link = p.locator("footer").getByRole("link", { name: /uso personal y no comercial/ });
  await link.waitFor();
  const box = await link.boundingBox();
  if (!box || box.height < 43.5) errors.push(`${where}: el pie de autoría mide menos de 44 px`);
  if ((await link.getAttribute("href")) !== "/legal/aviso") errors.push(`${where}: el pie no enlaza a /legal/aviso`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errors.push(`${where}: scroll horizontal a 390 px`);
  await link.focus();
  if (!(await link.evaluate((e) => e === document.activeElement))) errors.push(`${where}: el pie no recibe el foco`);
};
const run = Date.now();

// 1. Páginas públicas nuevas: condiciones, acerca de y enlace de contraseña no válido (axe)
{
  const p = await newPage();
  await go(p, "/legal/condiciones");
  await p.getByRole("heading", { name: /Condiciones de uso/ }).first().waitFor();
  await checkA11y(p, "/legal/condiciones");
  await go(p, "/reset?token=no-vale");
  await p.getByText("Enlace no válido").waitFor();
  await checkA11y(p, "/reset");
  await go(p, "/login");
  await checkAuthorshipFooter(p, "/login");
  await p.getByText("¿Olvidaste la contraseña?").click();
  await p.getByText(/administración/).first().waitFor();
  await go(p, "/register");
  // Sin marcar las condiciones el navegador no deja enviar (required) y la acción también lo exige
  if (!(await p.locator("input[name=terms]").evaluate((e) => (e as HTMLInputElement).required))) errors.push("la casilla de condiciones no es obligatoria");
  await p.context().close();
  log("condiciones, enlace no válido, ayuda de contraseña y casilla obligatoria en el registro");
}

// 2. Cuenta creada sin aceptar las condiciones → pantalla de condiciones antes de usar la app
const athleteEmail = `v19${run}@test.dev`;
const athletePw = newUser(athleteEmail, "ATHLETE", false);
const athlete = await newPage();
await login(athlete, athleteEmail, athletePw);
await athlete.getByRole("heading", { name: "Condiciones de uso de Atlenza" }).waitFor();
await checkA11y(athlete, "pantalla de condiciones");
if (await athlete.getByRole("navigation", { name: "Navegación principal" }).count()) errors.push("sin aceptar las condiciones se ve la navegación");
if (!(await athlete.getByRole("button", { name: "Aceptar y continuar" }).isDisabled())) errors.push("se pueden aceptar sin marcar la casilla");
await athlete.getByLabel(/He leído y acepto/).check();
await athlete.getByRole("button", { name: "Aceptar y continuar" }).click();
await athlete.getByRole("navigation", { name: "Navegación principal" }).first().waitFor();
await go(athlete, "/about");
await athlete.getByText("David Ornelas Luna").first().waitFor();
await athlete.getByText(/Open Food Facts/).first().waitFor();
await checkAuthorshipFooter(athlete, "/about");
await checkA11y(athlete, "/about");
if ((await athlete.request.get(B + "/api/admin/users")).status() !== 403) errors.push("un atleta no debe ver la lista de cuentas");
if ((await athlete.request.post(B + "/api/admin/invitations", { data: { email: null } })).status() !== 403) errors.push("un atleta no debe poder invitar");
log("pantalla de condiciones (sin navegación hasta aceptar), página Acerca de y API de administración cerrada a atletas");

// 3. Panel de administración: necesita segundo factor; invitar, revocar, enlace de contraseña nueva y suspender
const adminEmail = `v19admin${run}@test.dev`;
const admin = await newPage();
await login(admin, adminEmail, newUser(adminEmail, "ADMIN"));
await go(admin, "/admin");
await admin.getByText(/activa antes la verificación en dos pasos/).waitFor();
if ((await admin.request.get(B + "/api/admin/users")).status() !== 403) errors.push("admin sin segundo factor no debe ver las cuentas");
await addPasskey(admin);
await go(admin, "/settings");
await admin.getByRole("link", { name: "Abrir el panel de administración" }).first().waitFor();
await go(admin, "/admin");
await admin.getByLabel("Cuentas").getByText(athleteEmail).waitFor();
await checkA11y(admin, "/admin");

// v3.14 · copias cifradas: sin carpeta lo dice; con ella se descargan tal cual, y nadie más puede
const copies = process.env.BACKUP_VIEW_DIR;
if (copies) {
  rmSync(copies, { recursive: true, force: true });
  await go(admin, "/admin");
  await admin.getByTestId("backups-unreadable").waitFor();
  mkdirSync(copies, { recursive: true });
  const names = ["db-2026-12-26_0330.dump.age", "uploads-2026-12-26_0330.tgz.age", "db-2026-12-25_0330.dump.age", "month-db-2026-12-01_0330.dump.age"];
  for (const n of names) writeFileSync(`${copies}/${n}`, `cifrado ${n}`);
  await go(admin, "/admin");
  const last = admin.getByTestId("backups-last");
  if ((await last.getByRole("link").count()) !== 2) errors.push("la última copia no enseña sus dos ficheros");
  const [file] = await Promise.all([admin.waitForEvent("download"), last.getByRole("link", { name: /^Base de datos/ }).click()]);
  if (file.suggestedFilename() !== names[0] || readFileSync(await file.path(), "utf8") !== `cifrado ${names[0]}`) errors.push("la copia descargada no es la del servidor");
  await admin.getByTestId("backups-older").locator("summary").click();
  await checkA11y(admin, "/admin con copias");
  if (await admin.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errors.push("/admin con copias: scroll horizontal");
  await admin.getByTestId("backups-last").scrollIntoViewIfNeeded();
  await shot(admin, "03-copias");
  await go(admin, "/admin");
  // v3.19 · Google Drive: conectar lleva a Google pidiendo solo `drive.file`; una vuelta falsa no conecta nada
  // v3.20 · las claves se escriben en el panel; la dirección para Google sale ya hecha y el secreto no vuelve
  const drive = admin.getByTestId("backup-drive");
  if (await drive.getByTestId("backup-drive-setup").count()) {
    if (!/\/api\/admin\/backups\/drive\/callback$/.test(await drive.getByTestId("drive-redirect").innerText())) errors.push("no enseña la dirección de redirección para Google");
    await checkA11y(admin, "/admin configurar Drive");
    await shot(admin, "04-drive-configurar");
    await drive.getByLabel("ID de cliente").fill("123-prueba.apps.googleusercontent.com");
    await drive.getByLabel("Secreto del cliente").fill("secreto-de-prueba");
    await drive.getByRole("button", { name: "Guardar claves de Google" }).click();
  }
  await drive.getByRole("link", { name: "Conectar Google Drive" }).waitFor();
  if ((await admin.content()).includes("secreto-de-prueba")) errors.push("el secreto de Google vuelve a la página");
  const to = await admin.request.get(B + (await drive.getByRole("link", { name: "Conectar Google Drive" }).getAttribute("href")), { maxRedirects: 0 });
  const google = new URL(to.headers().location ?? "http://nada");
  if (google.host !== "accounts.google.com" || google.searchParams.get("scope") !== "https://www.googleapis.com/auth/drive.file" || !google.searchParams.get("state")) errors.push("conectar Google Drive no lleva a la pantalla de permiso de Google");
  await go(admin, "/api/admin/backups/drive/callback?code=x&state=a.b.c");
  await admin.getByTestId("backup-drive").getByText(/ha caducado/).waitFor();
  await admin.getByTestId("backup-drive").scrollIntoViewIfNeeded();
  await shot(admin, "04-copias-drive");
  for (const p of ["", "/connect", "/callback"]) if ((await athlete.request.get(`${B}/api/admin/backups/drive${p}`, { maxRedirects: 0 })).status() !== 403) errors.push(`una atleta llega a /api/admin/backups/drive${p}`);
  if (!/Última descarga desde aquí/.test(await admin.getByTestId("backups-last-download").innerText())) errors.push("no dice cuándo se descargó la última");
  for (const p of ["/api/admin/backups", `/api/admin/backups/${names[0]}`]) if ((await athlete.request.get(B + p)).status() !== 403) errors.push(`una atleta llega a ${p}`);
  if ((await admin.request.get(B + "/api/admin/backups/..%2F..%2Fetc%2Fpasswd")).status() !== 404) errors.push("se puede pedir un fichero de fuera de la carpeta");
  rmSync(copies, { recursive: true, force: true });
  log("copias: descarga de las cifradas solo para la administración");
}

// Invitar desde el panel: el enlace se ve una vez y la invitación queda pendiente; después se revoca
const invited = `v19inv${run}@test.dev`;
await admin.fill("#inv-email", invited);
await admin.getByRole("button", { name: "Crear invitación" }).click();
const inviteBox = admin.getByRole("status").filter({ hasText: "Invitación creada" });
const inviteUrl = await inviteBox.getByRole("textbox", { name: "Enlace", exact: true }).inputValue({ timeout: 15_000 });
if (!/\/register\?invite=[A-Za-z0-9_-]{43}$/.test(inviteUrl)) errors.push(`enlace de invitación raro: ${inviteUrl}`);
const pending = admin.getByLabel("Invitaciones pendientes").getByRole("listitem").filter({ hasText: invited });
await pending.waitFor();
await shot(admin, "01-admin");
if ((await admin.request.post(B + "/api/admin/invitations", { data: { email: athleteEmail } })).status() !== 409) errors.push("invitar a un email que ya tiene cuenta debería dar 409");
await pending.getByRole("button", { name: "Revocar" }).click();
await pending.waitFor({ state: "detached" });
await inviteBox.getByRole("button", { name: "Cerrar" }).click();
log("panel solo con segundo factor; invitación creada, enlace visible una vez, duplicado rechazado y revocación");

// Enlace de contraseña nueva: lo usa la atleta en otro dispositivo; su sesión anterior se cierra
await admin.getByRole("button", { name: `Enlace de contraseña nueva para ${athleteEmail}` }).click();
const resetUrl = await admin.getByRole("status").filter({ hasText: "ponga una contraseña nueva" }).getByRole("textbox", { name: "Enlace", exact: true }).inputValue({ timeout: 15_000 });
const resetPath = new URL(resetUrl, B).pathname + new URL(resetUrl, B).search;
if (!/^\/reset\?token=[A-Za-z0-9_-]{43}$/.test(resetPath)) errors.push(`enlace de contraseña raro: ${resetPath}`);
const other = await newPage();
await go(other, resetPath);
if (!(await other.getByText(athleteEmail).count())) errors.push("el enlace no indica a qué cuenta pertenece");
await checkA11y(other, "/reset (formulario)");
await other.fill("#password", "otra-contraseña-larga-9");
await other.fill("#confirm", "otra-contraseña-distinta");
await other.click("button[type=submit]");
await other.getByText(/no coinciden/).waitFor();
// React vacía el formulario tras cada envío
await other.fill("#password", "otra-contraseña-larga-9");
await other.fill("#confirm", "otra-contraseña-larga-9");
await other.click("button[type=submit]");
await other.getByText("Contraseña cambiada").waitFor();
await go(athlete, "/training");
if (!/\/login/.test(athlete.url())) errors.push("tras cambiar la contraseña la sesión anterior sigue abierta");
await login(athlete, athleteEmail, "otra-contraseña-larga-9");
await go(other, resetPath);
await other.getByText("Enlace no válido").waitFor();
log("enlace de contraseña nueva de un solo uso: confirma, cambia, cierra la sesión anterior y no se reutiliza");

// Suspender y reactivar desde el panel
await go(admin, "/admin");
const row = admin.getByLabel("Cuentas").getByRole("listitem").filter({ hasText: athleteEmail });
await row.getByRole("button", { name: "Suspender" }).click();
await admin.getByRole("alertdialog").getByRole("button", { name: "Suspender" }).click();
await row.getByText(/suspendida/).waitFor();
await go(athlete, "/training");
if (!/\/login/.test(athlete.url())) errors.push("la sesión de una cuenta suspendida sigue abierta");
await athlete.fill("#email", athleteEmail);
await athlete.fill("#password", "otra-contraseña-larga-9");
await athlete.click("button[type=submit]");
await athlete.getByText(/suspendida/).first().waitFor();
await row.getByRole("button", { name: "Reactivar" }).click();
await row.getByRole("button", { name: "Suspender" }).waitFor();
await login(athlete, athleteEmail, "otra-contraseña-larga-9");
if (await admin.getByLabel("Cuentas").getByRole("listitem").filter({ hasText: "(tú)" }).getByRole("button", { name: "Suspender" }).count()) {
  errors.push("la administración puede suspenderse a sí misma");
}
await shot(admin, "02-cuentas");
log("suspender expulsa y bloquea el acceso; reactivar lo devuelve; nunca la propia cuenta");

// 4. IA propia: modelo local autorizado por la administración (servidor simulado compatible con OpenAI
//    en AI_LOCAL_BASE_URLS), consentimiento con el nombre del proveedor, apuntes indexados y tutor.
const AI_PORT = Number(process.env.E2E_AI_PORT ?? 39999);
const AI_KEY = "sk-e2e-local-0123456789KLMN";
const aiSeen: Array<{ path: string; auth: string; body: string }> = [];
const mock = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    aiSeen.push({ path: req.url ?? "", auth: String(req.headers.authorization ?? ""), body: raw });
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== `Bearer ${AI_KEY}`) {
      res.statusCode = 401;
      return res.end('{"error":{"message":"bad key"}}');
    }
    const body = JSON.parse(raw || "{}") as { input?: string[] };
    if (req.url?.endsWith("/embeddings")) {
      return res.end(JSON.stringify({ data: (body.input ?? []).map((_, i) => ({ index: i, embedding: Array.from({ length: 768 }, (_, j) => (j === 0 ? 1 : j === 1 ? 0.5 : 0)) })) }));
    }
    res.end(JSON.stringify({ choices: [{ message: { content: "Según tus apuntes, la glucólisis anaeróbica produce lactato [1]." } }] }));
  });
});
await new Promise<void>((r) => mock.listen(AI_PORT, "127.0.0.1", r));
{
  const p = athlete;
  await go(p, "/settings#ia");
  await p.getByRole("status", { name: "IA en uso" }).waitFor();
  await checkA11y(p, "/settings (IA)");
  await p.selectOption("#ai-provider", "OPENAI");
  await p.selectOption("#ai-service", `http://127.0.0.1:${AI_PORT}/v1`);
  await p.fill("#ai-model", "llama3.1");
  await p.fill("#ai-embed", "nomic-embed-text");
  await p.fill("#ai-key", AI_KEY);
  await p.getByRole("button", { name: "Guardar y probar" }).click();
  await p.getByRole("status", { name: "IA en uso" }).getByText(/modelo local de este servidor · llama3\.1/).waitFor({ timeout: 30_000 });
  if ((await p.content()).includes(AI_KEY)) errors.push("la clave de la IA aparece en la página");
  const view = await (await p.request.get(B + "/api/account/ai-provider")).text();
  if (view.includes(AI_KEY) || !view.includes("KLMN")) errors.push("la API de la IA propia muestra la clave o no muestra su pista");
  await p.getByLabel("Permitir enviar datos a modelo local de este servidor").click();
  await p.getByText("IA activada").first().waitFor();

  const up = await p.request.post(B + "/api/ai/documents", {
    multipart: { file: { name: "metabolismo.txt", mimeType: "text/plain", buffer: Buffer.from("La glucólisis anaeróbica produce lactato durante los esfuerzos intensos.\n\n".repeat(20)) }, title: "Metabolismo V19" },
  });
  if (!up.ok()) errors.push(`subir apuntes: ${up.status()} ${(await up.text()).slice(0, 160)}`);
  const docId = ((await up.json().catch(() => ({}))) as { id?: string }).id;
  let status = "PENDING";
  for (let i = 0; i < 60 && docId && !["EMBEDDED", "FAILED"].includes(status); i++) {
    await p.waitForTimeout(500);
    const docs = (await (await p.request.get(B + "/api/ai/documents")).json()) as Array<{ id: string; status: string; error: string | null }>;
    const d = docs.find((x) => x.id === docId);
    status = d?.status ?? "?";
    if (status === "FAILED") errors.push(`indexar apuntes: ${d?.error}`);
  }
  if (status !== "EMBEDDED") errors.push(`los apuntes no se indexaron (${status})`);
  const ask = await p.request.post(B + "/api/ai/study/chat", { data: { question: "¿Qué produce la glucólisis?" } });
  const answer = (await ask.json().catch(() => ({}))) as { message?: { content?: string; citations?: unknown[] } };
  if (!answer.message?.content?.includes("lactato") || !answer.message.citations?.length) errors.push(`tutor: ${ask.status()} ${JSON.stringify(answer).slice(0, 200)}`);
  if (!aiSeen.some((s) => s.path === "/v1/embeddings") || !aiSeen.some((s) => s.body.includes("¿Qué produce la glucólisis?"))) errors.push("los datos no llegaron al proveedor del usuario");
  if (aiSeen.some((s) => s.auth !== `Bearer ${AI_KEY}`)) errors.push("alguna llamada a la IA sin la clave del usuario");
  await shot(p, "03-ia-propia");
  log("IA propia (modelo local): se prueba al guardar, la clave no se muestra, consentimiento con su nombre, apuntes indexados y tutor con citas");
}
mock.close();

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("OK v19");
