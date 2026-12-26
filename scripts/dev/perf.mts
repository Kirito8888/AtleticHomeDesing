// AT12 (v3.10): SOLO mide rendimiento de «Hoy» (/), /training, /recovery y /nutrition a 390 px. No toca código de producto.
// Lo lanza scripts/dev/perf.sh (dos pasadas + comparación); a mano:
//   BASE_URL=http://localhost:3100 npx tsx scripts/dev/perf.mts               → una pasada, JSON en $PERF_JSON
//   npx tsx scripts/dev/perf.mts --compare a.json b.json [--out docs/rendimiento-v3-10.md]
// Qué mide por ruta (sesión sintética nueva en cada pasada, mismo volumen):
//   · TTFB, FCP, DOMContentLoaded, load y «datos» (fin de la última respuesta /api/ tras la carga; queda en el JSON): mediana/p90 de PERF_RUNS.
//   · JS: scripts descargados en la primera visita con caché vacía (nº, KB por la red y KB descomprimidos), su load y el tamaño del HTML.
//   · Consultas a Postgres (log de la BD de desarrollo, como e2e/v24a): «SSR» = solo el documento (context.request, sin
//     navegador) y «visita» = navegación completa (SSR + prefetch RSC + fetch /api/ del cliente). Desglose por tabla.
// Opciones: PERF_ROLE (ATHLETE) · PERF_RUNS (25) · PERF_COLD (9) · PERF_JSON (salida) · PG_LOG (/tmp/lifeos-pg/log) · CHROMIUM_PATH.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

type Stat = { cold: number; med: number; p90: number; runs: number[] };
type RouteRes = {
  url: string;
  status: number;
  ttfb: Stat; fcp: Stat; dcl: Stat; load: Stat; data: Stat;
  apiCalls: number;
  js: { files: number; transferKB: number; decodedKB: number; htmlKB: number; coldLoad: number; biggest: { name: string; kb: number }[] };
  ssr: { queries: number; ms: number; byTable: Record<string, number> };
  visit: { queries: number; ms: number; requests: number; byTable: Record<string, number> };
};
type Run = { date: string; runs: number; seed: Record<string, number>; routes: RouteRes[] };

const ROUTES = ["/", "/training", "/recovery", "/nutrition"];
const LABEL: Record<string, string> = { "/": "«Hoy» (`/`)", "/training": "`/training`", "/recovery": "`/recovery`", "/nutrition": "`/nutrition`" };
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };
const p90 = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)]; };
const r1 = (n: number) => Math.round(n * 10) / 10;

// ======================================================================================================
// Comparación de dos pasadas → tabla (y, con --out, la escribe entre marcadores en el informe)
// ======================================================================================================
if (process.argv[2] === "--compare") {
  const [a, b] = [process.argv[3], process.argv[4]].map((f) => JSON.parse(readFileSync(f, "utf8")) as Run);
  const outIdx = process.argv.indexOf("--out");
  const pct = (x: number, y: number) => (Math.max(x, y) === 0 ? 0 : (Math.abs(x - y) / Math.max(x, y)) * 100);
  // Las cifras de pocos ms están dominadas por el reloj: además del %, se acepta una diferencia absoluta pequeña.
  const stable = (x: number, y: number, absTol: number) => pct(x, y) <= 10 || Math.abs(x - y) <= absTol;
  const rows: string[] = [];
  const unstable: string[] = [];
  const cell = (k: string, url: string, x: number, y: number, unit: string, absTol: number, dec = 0) => {
    const ok = stable(x, y, absTol);
    if (!ok) unstable.push(`${url} · ${k}: ${x.toFixed(dec)} vs ${y.toFixed(dec)} ${unit} (${pct(x, y).toFixed(0)} %)`);
    return `${x.toFixed(dec)} / ${y.toFixed(dec)}${ok ? "" : " ⚠"}`;
  };
  rows.push("| Ruta | TTFB mediana (ms) | FCP (ms) | load (ms) | load caché vacía (ms) | fetch /api tras cargar | Consultas SSR | Consultas visita | ms BD visita | JS (nº · KB red · KB descomp.) | HTML (KB) |");
  rows.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const url of ROUTES) {
    const x = a.routes.find((r) => r.url === url)!, y = b.routes.find((r) => r.url === url)!;
    rows.push(
      `| ${LABEL[url]} | ${cell("TTFB", url, x.ttfb.med, y.ttfb.med, "ms", 5)} | ${cell("FCP", url, x.fcp.med, y.fcp.med, "ms", 8)} | ${cell("load", url, x.load.med, y.load.med, "ms", 8)} | ${cell("load caché vacía", url, x.js.coldLoad, y.js.coldLoad, "ms", 15)} | ${x.apiCalls} / ${y.apiCalls} | ${cell("consultas SSR", url, x.ssr.queries, y.ssr.queries, "", 2)} | ${cell("consultas visita", url, x.visit.queries, y.visit.queries, "", 3)} | ${cell("ms BD", url, x.visit.ms, y.visit.ms, "ms", 3, 1)} | ${x.js.files} · ${x.js.transferKB} · ${x.js.decodedKB} / ${y.js.files} · ${y.js.transferKB} · ${y.js.decodedKB}${stable(x.js.decodedKB, y.js.decodedKB, 1) ? "" : " ⚠"} | ${x.js.htmlKB} / ${y.js.htmlKB} |`,
    );
  }
  const detail: string[] = [];
  for (const url of ROUTES) {
    const x = a.routes.find((r) => r.url === url)!;
    const tables = Object.entries(x.visit.byTable).sort((p, q) => q[1] - p[1]).slice(0, 6).map(([t, n]) => `${t} ${n}`).join(", ");
    const ssrT = Object.entries(x.ssr.byTable).sort((p, q) => q[1] - p[1]).slice(0, 6).map(([t, n]) => `${t} ${n}`).join(", ");
    detail.push(`- ${LABEL[url]} · primera visita TTFB ${x.ttfb.cold.toFixed(0)} ms, load ${x.load.cold.toFixed(0)} ms · p90 TTFB ${x.ttfb.p90.toFixed(0)} / load ${x.load.p90.toFixed(0)} ms · peticiones al servidor en la visita: ${x.visit.requests}`);
    detail.push(`  - Tablas (SSR): ${ssrT || "—"}`);
    detail.push(`  - Tablas (visita): ${tables || "—"}`);
    detail.push(`  - JS más pesado: ${x.js.biggest.map((f) => `${f.name} ${f.kb} KB`).join(", ")}`);
  }
  // JS por ruta según el build (manifiesto de referencias de cliente): propio de la página frente a lo de los layouts
  const MANIFEST_DIR: Record<string, string> = { "/": "(home)", "/training": "training/(index)", "/recovery": "recovery/(index)", "/nutrition": "nutrition/(index)" };
  const buildRows: string[] = [];
  const chunkCount = new Map<string, number>();
  const perRoute: { url: string; own: string[]; shared: string[] }[] = [];
  for (const url of ROUTES) {
    const f = `${process.cwd()}/.next/server/app/(app)/${MANIFEST_DIR[url]}/page_client-reference-manifest.js`;
    if (!existsSync(f)) continue;
    const g = globalThis as unknown as { self: unknown; __RSC_MANIFEST: Record<string, { entryJSFiles: Record<string, string[]> }> };
    g.self = globalThis;
    g.__RSC_MANIFEST = {};
    new Function("self", readFileSync(f, "utf8"))(globalThis);
    const ej = Object.values(g.__RSC_MANIFEST)[0].entryJSFiles;
    const pageKey = Object.keys(ej).find((k) => k.endsWith("/page"))!;
    const shared = [...new Set(Object.entries(ej).filter(([k]) => k !== pageKey).flatMap(([, v]) => v))];
    const own = ej[pageKey].filter((c) => !shared.includes(c));
    for (const c of own) chunkCount.set(c, (chunkCount.get(c) ?? 0) + 1);
    perRoute.push({ url, own, shared });
  }
  const kb = (c: string) => Math.round(statSync(`.next/${c}`).size / 1024);
  if (perRoute.length) {
    buildRows.push("| Ruta | JS de layouts (KB, sin comprimir) | JS propio de la página (KB) | de ello, trozos compartidos por las 4 páginas (KB) |", "|---|---|---|---|");
    for (const r of perRoute) {
      const common = r.own.filter((c) => chunkCount.get(c) === perRoute.length);
      buildRows.push(`| ${LABEL[r.url]} | ${r.shared.reduce((t, c) => t + kb(c), 0)} | ${r.own.reduce((t, c) => t + kb(c), 0)} | ${common.map((c) => `${c.split("/").pop()} ${kb(c)}`).join(", ") || "—"} |`);
    }
  }
  const md =
    `Pasada 1: ${a.date} · pasada 2: ${b.date} · ${a.runs} visitas intercaladas por ruta (mediana) · carga con caché vacía y BD: mediana de 9 y 3 · 390×844 · datos sintéticos: ` +
    `${Object.entries(a.seed).map(([k, v]) => `${v} ${k}`).join(", ")}.\n\nCada celda es «pasada 1 / pasada 2»; ⚠ = difieren más de un 10 % ` +
    `(y más que el margen absoluto del reloj: 5 ms TTFB, 8 ms FCP/load, 15 ms la carga con caché vacía, 2–3 consultas).\n\n${rows.join("\n")}\n\n` +
    (buildRows.length ? `JS por ruta según el build (\`.next\`, mismo en las dos pasadas):\n\n${buildRows.join("\n")}\n\n` : "") +
    `Detalle (pasada 1):\n${detail.join("\n")}\n\n` +
    (unstable.length ? `Fuera de ± 10 %:\n${unstable.map((u) => `- ${u}`).join("\n")}\n` : "Las dos pasadas quedan dentro de ± 10 % en todas las cifras.\n");
  console.log(md);
  if (outIdx > 0) {
    const f = process.argv[outIdx + 1];
    const s = "<!-- perf:start -->", e = "<!-- perf:end -->";
    const cur = existsSync(f) ? readFileSync(f, "utf8") : `${s}\n${e}\n`;
    const i = cur.indexOf(s), j = cur.indexOf(e);
    writeFileSync(f, i >= 0 && j > i ? `${cur.slice(0, i + s.length)}\n${md}${cur.slice(j)}` : `${cur}\n${s}\n${md}${e}\n`);
  }
  process.exit(unstable.length ? 2 : 0);
}

// ======================================================================================================
// Una pasada
// ======================================================================================================
const B = process.env.BASE_URL ?? "http://localhost:3100";
const RUNS = Math.max(3, Number(process.env.PERF_RUNS) || 25);
const COLD = Math.max(1, Number(process.env.PERF_COLD) || 9); // cargas con caché vacía por ruta (mediana)
const PG_LOG = process.env.PG_LOG ?? "/tmp/lifeos-pg/log";
const OUT = process.env.PERF_JSON ?? "/tmp/atlenza-perf/run.json";
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*$/, "");
if (!dbUrl) throw new Error("falta DATABASE_URL (set -a; . ./.env.local; set +a)");
if (!existsSync(PG_LOG)) throw new Error(`sin log de Postgres en ${PG_LOG}`);
const log = (...a: unknown[]) => console.log("✔", ...a);
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-qAt", "-c", sql], { encoding: "utf8" });

const browser: Browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctxOpts = (ip: string) => ({
  viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme: "light" as const,
  extraHTTPHeaders: { "x-forwarded-for": ip },
});
const newUser = (email: string, name: string) => {
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", name, "--role", process.env.PERF_ROLE ?? "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error(`no se pudo crear ${email}`);
  return pw;
};
const errors: string[] = [];
const api = async (p: Page, method: string, url: string, body?: unknown) => {
  const r = await p.request.fetch(B + url, { method, data: body });
  if (r.status() >= 400) errors.push(`${method} ${url} → ${r.status()} ${(await r.text()).slice(0, 120)}`);
  return r.status() < 300 ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null;
};

// ---------- Datos sintéticos (todo inventado; misma forma en cada pasada) ----------
const stamp = Date.now();
const email = `perf-at-${stamp}@e2e.test`;
const pw = newUser(email, "Atleta sintética perf");
const ip = `198.51.100.${10 + (stamp % 200)}`;
const ctx: BrowserContext = await browser.newContext(ctxOpts(ip));
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
await page.goto(B + "/login", { waitUntil: "load" });
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

const day = (back: number) => new Date(Date.now() - back * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
await api(page, "PATCH", "/api/profile", { primaryEvent: "jabalina", sex: "FEMALE", heightCm: 172, bodyWeightKg: 68 });
const exList = (await (await page.request.get(B + "/api/training/exercises")).json()) as { id: string }[];
const exIds = exList.slice(0, 4).map((e) => e.id);
const HIST = 180, REC = 90, FOOD_DAYS = 60, MORNING = 30;
for (let i = 0; i < HIST; i++) {
  const k = i % 3;
  const base = { date: day(HIST - i), status: "COMPLETED", durationSec: 3000 + (i % 7) * 300, sessionRpe: 5 + (i % 4) };
  const body =
    k === 0
      ? { ...base, type: "STRENGTH", discipline: "THROWS", strength: { bodyWeightKg: 70, sets: exIds.flatMap((id, j) => [0, 1, 2].map((s) => ({ exerciseId: id, reps: 5 + s, weightKg: 40 + j * 10 + (i % 9), rpe: 7 + (s % 2) }))) } }
      : k === 1
        ? { ...base, type: "TECHNICAL", discipline: "THROWS", technical: { event: "JAVELIN", implementWeightG: 800, attempts: Array.from({ length: 8 }, (_, a) => ({ markM: 48 + ((i + a * 3) % 12) + a / 10 })) } }
        : { ...base, type: "TRACK", track: { modality: "SPRINT", surface: "TRACK", distanceM: 1800, movingTimeSec: 1500, hrAvg: 150, hrMax: 182, intervals: Array.from({ length: 6 }, (_, r) => ({ repetition: r + 1, distanceM: 200, timeSec: 27 + (r % 3) * 0.4, recoverySec: 120 })) } };
  await api(page, "POST", "/api/training/sessions", body);
}
// Sesión planificada hoy (para que «Hoy» tenga la sesión del día)
await api(page, "POST", "/api/training/sessions", { date: day(0), status: "PLANNED", type: "TECHNICAL", discipline: "THROWS", title: "Lanzamientos sintéticos", tags: [], technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [] } });
for (let d = REC; d >= 1; d--) {
  await api(page, "POST", "/api/recovery", { date: day(d), sleepHours: 7 + (d % 3) * 0.5, sleepQuality: 3 + (d % 3), hrvRmssdMs: 55 + (d % 11), restingHr: 50 + (d % 6), fatigue: 2 + (d % 3), bodyWeightKg: 68 + (d % 5) / 10 });
}
for (let d = FOOD_DAYS - 1; d >= 0; d--) {
  await api(page, "POST", "/api/nutrition/entries", { date: day(d), mealType: "BREAKFAST", customName: "Avena sintética", quantityG: 80, kcal: 300, proteinG: 10, carbsG: 50, fatG: 6 });
  await api(page, "POST", "/api/nutrition/entries", { date: day(d), mealType: "LUNCH", customName: "Arroz sintético", quantityG: 250, kcal: 520, proteinG: 30, carbsG: 70, fatG: 12 });
}
await api(page, "POST", "/api/nutrition/goals", { effectiveFrom: "2026-01-01", kcal: 2800, proteinG: 150, carbsG: 330, fatG: 80 });
const zone = await api(page, "POST", "/api/recovery/morning/zones", { name: "Zona sintética", side: "none", days: [1, 2, 3, 4, 5, 6, 7] });
const zoneId = zone?.id as string | undefined;
if (zoneId) for (let d = MORNING; d >= 1; d--) await api(page, "POST", "/api/recovery/morning", { date: day(d), zones: { [zoneId]: d % 3 } });
await api(page, "PATCH", "/api/settings/prefs", { throwCount: { kinds: ["FULL"] } });
await api(page, "POST", "/api/settings/rules", { key: "tope-sesion", kind: "throw-cap-session", enabled: true, params: { max: 30 } });
await api(page, "POST", "/api/settings/rules", { key: "tope-semana", kind: "throw-cap-week", enabled: true, params: { max: 120 } });
await api(page, "POST", "/api/planning/events", { type: "COMPETITION", title: "Control sintético", startAt: day(-20), location: "Pista" });
const seed = { "entrenos": HIST, "días de recuperación": REC, "tomas de comida": FOOD_DAYS * 2, "controles de la mañana": zoneId ? MORNING : 0, "reglas activas": 2 };
if (errors.length) { console.error("✘ siembra:\n" + errors.slice(0, 10).join("\n")); process.exit(1); }
log(`datos sintéticos: ${JSON.stringify(seed)}`);
const state = await ctx.storageState();

// ---------- Tiempos (contexto caliente) ----------
type Visit = { status: number; ttfb: number; fcp: number; dcl: number; load: number; data: number; api: number };
const visit = async (p: Page, url: string): Promise<Visit> => {
  const resp = await p.goto(B + url, { waitUntil: "load" });
  await p.waitForLoadState("networkidle").catch(() => {});
  const t = await p.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    const apis = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => r.initiatorType === "fetch" && new URL(r.name).pathname.startsWith("/api/"));
    const data = Math.max(n.loadEventEnd, ...apis.map((r) => r.responseEnd));
    return { ttfb: n.responseStart - n.requestStart, fcp, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, data, api: apis.length };
  });
  return { status: resp?.status() ?? 0, ...t };
};
const stat = (cold: number, runs: number[]): Stat => ({ cold: r1(cold), med: r1(median(runs)), p90: r1(p90(runs)), runs: runs.map(r1) });
const results: RouteRes[] = [];
// Calentamiento del servidor (JIT, conexiones del pool) con las cuatro rutas, sin contar. Luego las visitas se INTERCALAN
// (ronda 1: las cuatro rutas, ronda 2: las cuatro…) para que una racha de ruido del contenedor reparta entre todas.
for (let i = 0; i < 2; i++) for (const url of ROUTES) await visit(page, url);
const firsts = new Map<string, Visit>();
for (const url of ROUTES) firsts.set(url, await visit(page, url));
const visits = new Map<string, Visit[]>(ROUTES.map((u) => [u, []]));
for (let i = 0; i < RUNS; i++) for (const url of ROUTES) visits.get(url)!.push(await visit(page, url));
for (const url of ROUTES) {
  const first = firsts.get(url)!;
  const v = visits.get(url)!;
  if (v.some((x) => x.status >= 400)) errors.push(`${url}: HTTP ${v.find((x) => x.status >= 400)!.status}`);
  results.push({
    url, status: v[v.length - 1].status,
    ttfb: stat(first.ttfb, v.map((x) => x.ttfb)), fcp: stat(first.fcp, v.map((x) => x.fcp)), dcl: stat(first.dcl, v.map((x) => x.dcl)),
    load: stat(first.load, v.map((x) => x.load)), data: stat(first.data, v.map((x) => x.data)),
    apiCalls: median(v.map((x) => x.api)),
    js: { files: 0, transferKB: 0, decodedKB: 0, htmlKB: 0, coldLoad: 0, biggest: [] },
    ssr: { queries: 0, ms: 0, byTable: {} }, visit: { queries: 0, ms: 0, requests: 0, byTable: {} },
  });
}
log("tiempos medidos");

// ---------- JS por ruta: primera visita con caché vacía (contexto nuevo con la misma sesión) ----------
const coldLoads = new Map<string, number[]>();
for (const res of results) for (let k = 0; k < COLD; k++) {
  const c = await browser.newContext({ ...ctxOpts(ip), storageState: state });
  const p = await c.newPage();
  await p.goto(B + res.url, { waitUntil: "load" });
  await p.waitForLoadState("networkidle").catch(() => {});
  const js = await p.evaluate(() => {
    const all = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const scripts = all.filter((r) => r.initiatorType === "script" || /\.js(\?|$)/.test(new URL(r.name).pathname));
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return {
      files: scripts.length,
      transfer: scripts.reduce((s, r) => s + r.transferSize, 0),
      decoded: scripts.reduce((s, r) => s + r.decodedBodySize, 0),
      html: nav.decodedBodySize,
      load: nav.loadEventEnd,
      biggest: scripts.sort((a, b) => b.decodedBodySize - a.decodedBodySize).slice(0, 3).map((r) => ({ name: new URL(r.name).pathname.split("/").pop() ?? "", kb: Math.round(r.decodedBodySize / 1024) })),
    };
  });
  res.js = { files: js.files, transferKB: Math.round(js.transfer / 1024), decodedKB: Math.round(js.decoded / 1024), htmlKB: Math.round(js.html / 1024), coldLoad: r1(js.load), biggest: js.biggest };
  coldLoads.set(res.url, [...(coldLoads.get(res.url) ?? []), js.load]);
  if (k === COLD - 1) res.js.coldLoad = r1(median(coldLoads.get(res.url)!));
  await c.close();
}
log("JS por ruta medido");

// ---------- Consultas a Postgres por ruta ----------
const readFrom = (offset: number) => {
  const size = statSync(PG_LOG).size;
  const buf = Buffer.alloc(Math.max(0, size - offset));
  const fd = openSync(PG_LOG, "r");
  readSync(fd, buf, 0, buf.length, offset);
  closeSync(fd);
  return buf.toString("utf8");
};
const parse = (text: string) => {
  const stm = [...text.matchAll(/duration: ([\d.]+) ms\s+(?:execute [^:]*|statement): ([^\n]*)/g)].filter(
    (m) => !/^(BEGIN|COMMIT|ROLLBACK|SELECT pg_|SET |DEALLOCATE|SELECT 1)/i.test(m[2].trim()),
  );
  const byTable: Record<string, number> = {};
  for (const m of stm) {
    const t = m[2].match(/(?:FROM|INTO|UPDATE)\s+(?:"public"\.)?"(\w+)"/i)?.[1] ?? (m[2].trim() ? "(otra)" : "(multilínea)");
    byTable[t] = (byTable[t] ?? 0) + 1;
  }
  return { queries: stm.length, ms: r1(stm.reduce((s, m) => s + Number(m[1]), 0)), byTable };
};
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  psql("ALTER SYSTEM SET log_min_duration_statement = 0");
  psql("SELECT pg_reload_conf()");
  await settle(500);
  const DB_REPS = 3; // mediana de 3 medidas: el nº de consultas es estable, el tiempo en BD (pocos ms) no
  const pick = <T extends { queries: number; ms: number }>(xs: T[]) => {
    const sorted = [...xs].sort((a, b) => a.ms - b.ms);
    return { ...sorted[Math.floor((sorted.length - 1) / 2)], queries: median(xs.map((x) => x.queries)) };
  };
  for (const res of results) {
    const ssr: ReturnType<typeof parse>[] = [];
    const vis: (ReturnType<typeof parse> & { requests: number })[] = [];
    await ctx.request.get(B + res.url); // calienta
    for (let k = 0; k < DB_REPS; k++) {
      // SSR: solo el documento HTML, con las cookies de la sesión y sin navegador (ni prefetch ni fetch del cliente)
      await settle(200);
      let off = statSync(PG_LOG).size;
      const doc = await ctx.request.get(B + res.url);
      if (doc.status() >= 400) errors.push(`${res.url} SSR → ${doc.status()}`);
      await settle(300);
      ssr.push(parse(readFrom(off)));
      // Visita completa: navegación + prefetch RSC de los enlaces + fetch /api/ del cliente, hasta reposo de red
      await page.goto(B + "/about", { waitUntil: "load" });
      await page.waitForLoadState("networkidle").catch(() => {});
      await settle(300);
      let requests = 0;
      const onReq = (r: { url: () => string }) => { if (r.url().startsWith(B) && !/\/_next\/static\//.test(r.url())) requests++; };
      page.on("request", onReq);
      off = statSync(PG_LOG).size;
      await page.goto(B + res.url, { waitUntil: "load" });
      await page.waitForLoadState("networkidle").catch(() => {});
      await settle(400);
      page.off("request", onReq);
      vis.push({ ...parse(readFrom(off)), requests });
    }
    res.ssr = pick(ssr);
    res.visit = pick(vis);
  }
  log("consultas por ruta contadas");
} finally {
  psql("ALTER SYSTEM RESET log_min_duration_statement");
  psql("SELECT pg_reload_conf()");
}

await browser.close();
const run: Run = { date: new Date().toISOString().slice(0, 16).replace("T", " "), runs: RUNS, seed, routes: results };
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(run, null, 1));
for (const r of results) console.log(`${r.url}\tTTFB ${r.ttfb.med}\tload ${r.load.med}\tfrío ${r.js.coldLoad}\tSSR ${r.ssr.queries}q\tvisita ${r.visit.queries}q ${r.visit.ms}ms\tJS ${r.js.decodedKB} KB`);
if (errors.length) { console.error("✘ errores:\n" + errors.join("\n")); process.exit(1); }
log(`pasada guardada en ${OUT}`);
