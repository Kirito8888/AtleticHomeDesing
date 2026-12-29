import "server-only";

import { createReadStream } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { type AuditContext, recordEvent } from "@/lib/security/audit";

/**
 * v3.14 · Copias del servicio `backup`, para descargarlas desde Administración y guardarlas fuera del servidor.
 * La carpeta se monta en la web en **solo lectura** y los ficheros van cifrados con age: la clave privada no está aquí, así que ni la
 * app ni quien robe una sesión pueden leerlos. Solo se sirven nombres con el formato exacto del servicio (ni rutas ni enlaces).
 */
const NAME = /^(month-)?(db|uploads)-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})\.(dump|tgz)\.age$/;
const EVENT = "Copia cifrada del servidor";
export const backupDir = () => process.env.BACKUP_VIEW_DIR || "/backups";

export interface BackupFile {
  name: string;
  kind: "db" | "uploads";
  monthly: boolean;
  /** Hora local del servicio de copias, tal cual va en el nombre: «AAAA-MM-DD HH:mm». */
  stamp: string;
  bytes: number;
}
export interface BackupList {
  readable: boolean;
  files: BackupFile[];
  lastDownloadAt: string | null;
}

export function parseBackupName(name: string): Omit<BackupFile, "bytes"> | null {
  const m = NAME.exec(name);
  if (!m || (m[2] === "db") !== (m[6] === "dump")) return null;
  return { name, kind: m[2] as "db" | "uploads", monthly: Boolean(m[1]), stamp: `${m[3]} ${m[4]}:${m[5]}` };
}

/** Las copias que hay, de la más nueva a la más vieja. Sin carpeta o sin permiso, `readable: false` (y la pantalla dice qué hacer). */
export async function listBackups(): Promise<BackupList> {
  const last = await prisma.securityEvent.findFirst({ where: { type: "DATA_EXPORTED", detail: { startsWith: EVENT } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const lastDownloadAt = last?.createdAt.toISOString() ?? null;
  let names: string[];
  try {
    names = await readdir(/* turbopackIgnore: true */ backupDir());
  } catch {
    return { readable: false, files: [], lastDownloadAt };
  }
  const files: BackupFile[] = [];
  for (const n of names) {
    const p = parseBackupName(n);
    const st = p && (await lstat(path.join(/* turbopackIgnore: true */ backupDir(), n)).catch(() => null));
    if (p && st?.isFile()) files.push({ ...p, bytes: st.size });
  }
  files.sort((a, b) => b.stamp.localeCompare(a.stamp) || Number(a.monthly) - Number(b.monthly) || a.kind.localeCompare(b.kind));
  return { readable: true, files, lastDownloadAt };
}

/** Abre una copia para enviarla por partes (puede pesar gigas: nunca se carga en memoria). Deja constancia en la actividad. */
export async function openBackup(adminId: string, name: string, ctx: AuditContext = {}): Promise<{ stream: ReadableStream; bytes: number; name: string }> {
  const p = parseBackupName(name);
  const file = p && path.join(/* turbopackIgnore: true */ backupDir(), p.name);
  const st = file ? await lstat(/* turbopackIgnore: true */ file).catch(() => null) : null;
  if (!p || !file || !st?.isFile()) throw new ApiError(404, "Copia no encontrada: puede que ya haya rotado");
  const node = createReadStream(/* turbopackIgnore: true */ file);
  await new Promise<void>((ok, bad) => node.once("open", () => ok()).once("error", bad)).catch(() => {
    throw new ApiError(503, "La app no tiene permiso para leer esa copia: actualiza el servicio de copias y espera a la siguiente");
  });
  await recordEvent(adminId, "DATA_EXPORTED", ctx, `${EVENT} · ${p.name}`);
  return { stream: Readable.toWeb(node) as ReadableStream, bytes: st.size, name: p.name };
}
