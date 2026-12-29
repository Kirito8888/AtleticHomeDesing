import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { type BackupFile, backupDir, listBackups, parseBackupName } from "@/lib/admin/backup-files";
import { ApiError } from "@/lib/api";
import { publicUrl } from "@/lib/auth/access";
import { env } from "@/lib/env";
import { withJobLock } from "@/lib/job-lock";
import { log } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { type AuditContext, recordEvent } from "@/lib/security/audit";
import { openJson, sealJson } from "@/lib/security/data-key";

/**
 * v3.19 · Copias cifradas a Google Drive. Sube los `.age` tal cual los deja el servicio `backup`: aquí no se descifra nada y Google
 * no puede leerlos. Permiso `drive.file`: la app solo ve lo que ella misma sube, no el resto del Drive. Una fila para todo el servidor.
 */
type Fetcher = typeof fetch;
const ID = "google-drive";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH = "https://oauth2.googleapis.com";
const API = "https://www.googleapis.com";
const FOLDER = "Atlenza · copias cifradas";
const FOLDER_MIME = "application/vnd.google-apps.folder";
/** Google exige trozos múltiplos de 256 KiB. */
const CHUNK = 8 * 1024 * 1024;
const STATE_MS = 10 * 60_000;
const DAY_MS = 864e5;
/** Aunque hayan caducado, en Drive quedan siempre las copias de la base de datos más nuevas. */
const KEEP_MIN = 3;
export const DRIVE_MAX_AGE_H = 48;
export const DRIVE_LOCK = "scheduler:backup-drive";
const CALLBACK = "/api/admin/backups/drive/callback";

/** Lo que da Google Cloud al crear el cliente OAuth. Se escribe en el panel (v3.20): nada en `.env.production`. */
export const driveClientSchema = z
  .object({
    clientId: z.string().trim().regex(/^[\w.-]{5,200}\.apps\.googleusercontent\.com$/, "El ID de cliente acaba en .apps.googleusercontent.com"),
    clientSecret: z.string().trim().regex(/^[\w-]{10,200}$/, "El secreto no tiene el formato de Google: cópialo entero, sin espacios"),
  })
  .strict();

export async function saveDriveClient(adminId: string, input: z.infer<typeof driveClientSchema>, ctx: AuditContext = {}) {
  const [old, linked] = await Promise.all([prisma.backupCloudClient.findUnique({ where: { id: ID } }), prisma.backupCloudLink.count({ where: { id: ID } })]);
  // El permiso ya dado pertenece al cliente con el que se dio: con otro, las subidas fallarían
  if (linked && old && old.clientId !== input.clientId) throw new ApiError(409, "Desconecta Google Drive antes de cambiar el ID de cliente");
  const data = { clientId: input.clientId, secretSealed: sealJson({ secret: input.clientSecret }) };
  await prisma.backupCloudClient.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
  await recordEvent(adminId, "BACKUP_CLOUD_CONFIGURED", ctx, "Google Drive");
}

async function driveClient() {
  const c = await prisma.backupCloudClient.findUnique({ where: { id: ID } });
  if (!c) throw new ApiError(409, "Falta configurar Google Drive: pon el ID de cliente y el secreto en Administración → Copias de seguridad");
  return { id: c.clientId, secret: openJson<{ secret: string }>(c.secretSealed).secret };
}

function hmac(text: string) {
  const s = env().AUTH_SECRET;
  if (!s) throw new ApiError(503, "Falta AUTH_SECRET");
  return createHmac("sha256", s).update(text).digest("base64url");
}
/** `state` firmado (quién y cuándo) contra CSRF; de él sale también el verificador PKCE, así que no hay nada que guardar. */
export function makeDriveState(userId: string, now = Date.now()) {
  const payload = `${userId}.${now}`;
  return `${payload}.${hmac(`drive-state:${payload}`)}`;
}
export function checkDriveState(state: string, userId: string, now = Date.now()) {
  const [uid, ts, sig] = state.split(".");
  if (!uid || !ts || !sig || uid !== userId) return false;
  const expected = Buffer.from(hmac(`drive-state:${uid}.${ts}`));
  const got = Buffer.from(sig);
  return expected.length === got.length && timingSafeEqual(expected, got) && now - Number(ts) < STATE_MS && now >= Number(ts);
}
const verifier = (state: string) => hmac(`drive-pkce:${state}`);

export async function driveAuthorizeUrl(userId: string) {
  const client = await driveClient();
  if (!env().AUTH_URL) throw new ApiError(503, "Falta AUTH_URL (la dirección pública https de Atlenza): Google la necesita para volver aquí");
  const state = makeDriveState(userId);
  const q = new URLSearchParams({
    client_id: client.id,
    redirect_uri: publicUrl(CALLBACK),
    response_type: "code",
    scope: SCOPE,
    // Sin `consent`, al reconectar Google no vuelve a dar el token de renovación
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier(state)).digest("base64url"),
    code_challenge_method: "S256",
  });
  return `${AUTH}?${q}`;
}

const RECONNECT = "Google ha retirado el permiso: vuelve a conectar Google Drive";

async function send(fetcher: Fetcher, url: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<Response> {
  try {
    // `manual`: el 308 de una subida por partes no es una redirección, y ninguna otra respuesta debería redirigir
    return await fetcher(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new ApiError(502, "Google Drive no responde");
  }
}

async function explain(r: Response): Promise<ApiError> {
  const body = (await r.json().catch(() => null)) as { error?: { errors?: Array<{ reason?: string }> } | string } | null;
  const reason = typeof body?.error === "string" ? body.error : (body?.error?.errors?.[0]?.reason ?? "");
  if (r.status === 401 || reason === "invalid_grant") return new ApiError(502, RECONNECT, { code: "drive_auth" });
  if (reason === "storageQuotaExceeded") return new ApiError(502, "No queda espacio en ese Google Drive");
  if (reason === "accessNotConfigured") return new ApiError(502, "La API de Google Drive no está activada en tu proyecto de Google Cloud");
  if (reason === "invalid_client" || reason === "unauthorized_client") return new ApiError(502, "Google no reconoce el cliente: revisa el ID de cliente y el secreto");
  return new ApiError(502, `Google Drive respondió ${r.status}${/^\w{1,40}$/.test(reason) ? ` (${reason})` : ""}`);
}

async function json<T>(fetcher: Fetcher, url: string, init: RequestInit = {}): Promise<T> {
  const r = await send(fetcher, url, init);
  if (!r.ok) throw await explain(r);
  return (await r.json()) as T;
}

type TokenResponse = { access_token: string; refresh_token?: string; scope?: string };
async function tokenRequest(fetcher: Fetcher, body: Record<string, string>) {
  const c = await driveClient();
  return json<TokenResponse>(fetcher, `${OAUTH}/token`, { method: "POST", body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }) });
}

/** Vuelta de Google: cambia el código por el token de renovación y lo guarda cifrado. */
export async function connectDrive(adminId: string, code: string, state: string, fetcher: Fetcher = fetch, ctx: AuditContext = {}) {
  const t = await tokenRequest(fetcher, { code, code_verifier: verifier(state), grant_type: "authorization_code", redirect_uri: publicUrl(CALLBACK) });
  // Google deja desmarcar el permiso en su pantalla
  if (!t.scope?.split(" ").includes(SCOPE) || !t.refresh_token) throw new ApiError(400, "Hace falta el permiso de guardar ficheros en Google Drive");
  const about = await json<{ user?: { emailAddress?: string } }>(fetcher, `${API}/drive/v3/about?fields=user(emailAddress)`, { headers: { authorization: `Bearer ${t.access_token}` } });
  const data = { tokenSealed: sealJson({ refresh: t.refresh_token }), account: about.user?.emailAddress ?? null, folderId: null, lastRunAt: null, lastOkAt: null, lastStamp: null, lastError: null, createdAt: new Date() };
  await prisma.backupCloudLink.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
  await recordEvent(adminId, "BACKUP_CLOUD_LINKED", ctx, "Google Drive");
}

/** Desconectar: retira el permiso en Google (si responde) y olvida el token. Lo ya subido se queda en Drive. */
export async function disconnectDrive(adminId: string, fetcher: Fetcher = fetch, ctx: AuditContext = {}) {
  const link = await prisma.backupCloudLink.findUnique({ where: { id: ID } });
  if (!link) return { removed: false, revoked: false };
  let revoked = false;
  try {
    revoked = (await send(fetcher, `${OAUTH}/revoke`, { method: "POST", body: new URLSearchParams({ token: openJson<{ refresh: string }>(link.tokenSealed).refresh }) })).ok;
  } catch {
    // Sin red o con otra clave de datos se borra igualmente aquí; en Google se retira a mano (la pantalla lo dice)
  }
  await prisma.backupCloudLink.deleteMany({ where: { id: ID } });
  await recordEvent(adminId, "BACKUP_CLOUD_UNLINKED", ctx, "Google Drive");
  return { removed: true, revoked };
}

type Remote = { id: string; name: string; size?: string; md5Checksum?: string };

async function listRemote(fetcher: Fetcher, auth: HeadersInit, q: string): Promise<Remote[]> {
  const out: Remote[] = [];
  let pageToken: string | undefined;
  do {
    const p = new URLSearchParams({ q, spaces: "drive", pageSize: "1000", fields: "nextPageToken,files(id,name,size,md5Checksum)", ...(pageToken ? { pageToken } : {}) });
    const r = await json<{ nextPageToken?: string; files: Remote[] }>(fetcher, `${API}/drive/v3/files?${p}`, { headers: auth });
    out.push(...r.files);
    pageToken = r.nextPageToken;
  } while (pageToken);
  return out;
}

/** La carpeta de las copias: la guardada si sigue ahí, otra que creara la app, o una nueva. */
async function ensureFolder(fetcher: Fetcher, auth: HeadersInit, known: string | null): Promise<string> {
  const mine = await listRemote(fetcher, auth, `mimeType='${FOLDER_MIME}' and trashed=false`);
  const found = mine.find((f) => f.id === known) ?? mine.find((f) => f.name === FOLDER);
  if (found) return found.id;
  return (await json<{ id: string }>(fetcher, `${API}/drive/v3/files?fields=id`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_MIME }) })).id;
}

async function md5(file: string): Promise<string> {
  const h = createHash("md5"); // lo que Google da para comprobar la subida; no protege nada
  for await (const c of createReadStream(/* turbopackIgnore: true */ file)) h.update(c as Buffer);
  return h.digest("hex");
}

/** Subida por partes (la copia de ficheros puede pesar gigas: nunca entera en memoria). Devuelve lo que Google dice haber guardado. */
async function upload(fetcher: Fetcher, auth: HeadersInit, folderId: string, f: BackupFile, file: string): Promise<Remote> {
  const start = await send(fetcher, `${API}/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,md5Checksum`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json", "x-upload-content-type": "application/octet-stream", "x-upload-content-length": String(f.bytes) },
    body: JSON.stringify({ name: f.name, parents: [folderId] }),
  });
  if (!start.ok) throw await explain(start);
  const session = start.headers.get("location");
  if (!session || new URL(session).origin !== API) throw new ApiError(502, "Google Drive no abrió la subida");
  const fh = await open(/* turbopackIgnore: true */ file, "r");
  try {
    for (let from = 0; from < f.bytes; ) {
      const buf = Buffer.alloc(Math.min(CHUNK, f.bytes - from));
      const { bytesRead } = await fh.read(buf, 0, buf.length, from);
      if (bytesRead !== buf.length) throw new ApiError(409, "La copia ha cambiado mientras se subía");
      const r = await send(fetcher, session, { method: "PUT", headers: { "content-range": `bytes ${from}-${from + buf.length - 1}/${f.bytes}` }, body: buf }, 5 * 60_000);
      if (r.ok) return (await r.json()) as Remote;
      if (r.status !== 308) throw await explain(r);
      // Google dice hasta dónde ha guardado; puede ser menos de lo enviado
      const next = Number(/^bytes=0-(\d+)$/.exec(r.headers.get("range") ?? "")?.[1] ?? -1) + 1;
      if (next <= from) throw new ApiError(502, "Google Drive no avanza con la subida");
      from = next;
    }
  } finally {
    await fh.close();
  }
  throw new ApiError(502, "Google Drive no confirmó la subida");
}

const num = (v: string | undefined, def: number) => (Number(v) > 0 ? Number(v) : def);
/** Los mismos plazos que el servicio de copias (14 días y 12 meses por defecto): es lo que promete la política de privacidad. */
export function expired(f: { stamp: string; monthly: boolean }, now: Date) {
  const days = f.monthly ? num(process.env.BACKUP_KEEP_MONTHS, 12) * 31 : num(process.env.BACKUP_KEEP_DAYS, 14);
  return now.getTime() - Date.parse(`${f.stamp.slice(0, 10)}T00:00:00Z`) > (days + 1) * DAY_MS;
}

export interface DriveRun {
  uploaded: number;
  deleted: number;
  stamp: string | null;
}

/** Sube lo que falte, comprobando el MD5 de cada fichero, y después borra lo caducado. Llamar siempre bajo `DRIVE_LOCK`. */
export async function pushBackups(opts: { fetcher?: Fetcher; now?: Date } = {}): Promise<DriveRun> {
  const fetcher = opts.fetcher ?? fetch;
  const now = opts.now ?? new Date();
  const link = await prisma.backupCloudLink.findUnique({ where: { id: ID } });
  if (!link) throw new ApiError(404, "Google Drive no está conectado");
  // `updateMany`: si alguien desconecta a mitad, no hay fila y no pasa nada
  const save = (data: Parameters<typeof prisma.backupCloudLink.updateMany>[0]["data"]) => prisma.backupCloudLink.updateMany({ where: { id: ID, tokenSealed: link.tokenSealed }, data });
  try {
    const local = await listBackups();
    if (!local.readable) throw new ApiError(503, "La app no puede leer la carpeta de copias del servidor");
    const wanted = local.files.filter((f) => !expired(f, now));
    if (!wanted.length) throw new ApiError(503, "No hay copias recientes que subir: revisa el servicio de copias");
    const refresh = openJson<{ refresh: string }>(link.tokenSealed).refresh;
    // El token de acceso dura una hora y una subida grande puede pasar de ahí: se pide uno por fichero
    const authorize = async () => ({ authorization: `Bearer ${(await tokenRequest(fetcher, { grant_type: "refresh_token", refresh_token: refresh })).access_token}` });
    let auth = await authorize();
    const folderId = await ensureFolder(fetcher, auth, link.folderId);
    if (folderId !== link.folderId) await save({ folderId });
    const remote = await listRemote(fetcher, auth, `'${folderId}' in parents and trashed=false`);
    let uploaded = 0;
    for (const f of wanted) {
      if (remote.some((r) => r.name === f.name && Number(r.size) === f.bytes)) continue;
      const file = path.join(/* turbopackIgnore: true */ backupDir(), f.name);
      if (uploaded) auth = await authorize();
      const got = await upload(fetcher, auth, folderId, f, file);
      if (got.md5Checksum !== (await md5(file))) {
        await send(fetcher, `${API}/drive/v3/files/${encodeURIComponent(got.id)}`, { method: "DELETE", headers: auth });
        throw new ApiError(502, `${f.name} llegó dañada a Google Drive: se volverá a subir`);
      }
      remote.push(got);
      uploaded++;
    }
    // Solo se borra si todo lo de arriba ha ido bien, solo lo que lleva nombre de copia y nunca las más nuevas
    const known = remote.flatMap((r) => (parseBackupName(r.name) ? [{ ...r, ...parseBackupName(r.name)! }] : []));
    const newest = new Set([...new Set(known.filter((r) => r.kind === "db").map((r) => r.stamp))].sort().slice(-KEEP_MIN));
    let deleted = 0;
    for (const r of known) {
      if (!expired(r, now) || newest.has(r.stamp)) continue;
      const d = await send(fetcher, `${API}/drive/v3/files/${encodeURIComponent(r.id)}`, { method: "DELETE", headers: auth });
      if (!d.ok && d.status !== 404) throw await explain(d);
      deleted++;
    }
    const stamp = wanted.find((f) => f.kind === "db")?.stamp ?? null;
    await save({ lastRunAt: now, lastOkAt: now, lastStamp: stamp, lastError: null });
    return { uploaded, deleted, stamp };
  } catch (e) {
    // Solo mensajes nuestros: un error ajeno podría llevar rutas del servidor
    await save({ lastRunAt: now, lastError: e instanceof ApiError ? e.message : "Fallo inesperado al subir las copias" });
    throw e;
  }
}

/** Tarea del planificador (cada hora): sin conexión no hace nada; un fallo queda en la tarjeta y se reintenta en la siguiente. */
export async function runDriveJob(fetcher: Fetcher = fetch): Promise<number> {
  if (!(await prisma.backupCloudLink.count({ where: { id: ID } }))) return 0;
  return pushBackups({ fetcher }).then(
    (r) => r.uploaded,
    (err) => {
      log.error("copias a Google Drive", { job: "backup-drive", err });
      return 0;
    },
  );
}

/** «Subir ahora» y justo tras conectar: en segundo plano, con el mismo cerrojo que el planificador. */
export function startDriveUpload() {
  void withJobLock(DRIVE_LOCK, () => runDriveJob()).catch((err) => log.error("copias a Google Drive", { job: "backup-drive", err }));
}

/** Aviso de la vigilancia: conectado, pero lo que hay en Drive se ha quedado viejo (también si las subidas «van bien» sin copias nuevas). */
export async function driveAlert(now = new Date()): Promise<string | null> {
  const link = await prisma.backupCloudLink.findUnique({ where: { id: ID }, select: { createdAt: true, lastStamp: true, lastError: true } });
  if (!link) return null;
  const since = link.lastStamp ? Date.parse(`${link.lastStamp.replace(" ", "T")}:00Z`) : link.createdAt.getTime();
  if (now.getTime() - since < DRIVE_MAX_AGE_H * 3600_000) return null;
  return `Google Drive no tiene una copia de las últimas ${DRIVE_MAX_AGE_H} horas${link.lastError ? ` (${link.lastError})` : ""}. Mira Administración → Copias de seguridad.`;
}

export interface DriveStatus {
  configured: boolean;
  /** El secreto no sale nunca; el ID sí (no es secreto). */
  clientId: string | null;
  /** La dirección exacta que hay que dar a Google; null si falta AUTH_URL. */
  redirectUri: string | null;
  connected: boolean;
  account: string | null;
  lastRunAt: string | null;
  lastOkAt: string | null;
  lastStamp: string | null;
  lastError: string | null;
}
export async function driveStatus(): Promise<DriveStatus> {
  const [l, c] = await Promise.all([prisma.backupCloudLink.findUnique({ where: { id: ID }, omit: { tokenSealed: true } }), prisma.backupCloudClient.findUnique({ where: { id: ID }, select: { clientId: true } })]);
  return { configured: Boolean(c), clientId: c?.clientId ?? null, redirectUri: env().AUTH_URL ? publicUrl(CALLBACK) : null, connected: Boolean(l), account: l?.account ?? null, lastRunAt: l?.lastRunAt?.toISOString() ?? null, lastOkAt: l?.lastOkAt?.toISOString() ?? null, lastStamp: l?.lastStamp ?? null, lastError: l?.lastError ?? null };
}
