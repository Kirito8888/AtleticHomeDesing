import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import { dataKey, previousDataKey } from "@/lib/security/data-key";
import { openBytes, sealBytes } from "@/lib/security/secret-box";

/**
 * v1.7 · Ficheros cifrados de cada usuario (fotos de lesión, justificantes). AES-256-GCM con la clave de
 * datos; en la BD solo la ruta relativa a UPLOAD_DIR/<usuario>. Borrar la cuenta borra la carpeta.
 */
export const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/webp": ".webp", "image/png": ".png", "application/pdf": ".pdf", "video/mp4": ".mp4", "video/webm": ".webm" };

/** Firma real del fichero (no lo que dice el navegador). */
export function sniffFile(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

export function userFile(userId: string, rel: string) {
  const base = path.resolve(/* turbopackIgnore: true */ env().UPLOAD_DIR, userId);
  const file = path.resolve(/* turbopackIgnore: true */ base, rel);
  if (!file.startsWith(base + path.sep)) throw new ApiError(400, "Ruta no válida");
  return file;
}

export async function writeSealed(userId: string, rel: string, buf: Buffer) {
  const file = userFile(userId, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, sealBytes(buf, dataKey()), { mode: 0o600 });
}

export async function readSealed(userId: string, rel: string) {
  return openBytes(await readFile(userFile(userId, rel)), [dataKey(), previousDataKey()]);
}

export async function removeSealed(userId: string, rels: string[]) {
  for (const rel of rels) if (rel) await rm(userFile(userId, rel), { force: true });
}

const IV = 12;
const HEAD = 28; // iv (12) + etiqueta (16), el mismo formato que `sealBytes`
const CHUNK = 1024 * 1024;
const keyBuf = (k: string) => Buffer.from(k, "base64");

/**
 * v3.16 V1 · Cifra mientras llega (clips de hasta 60 MB): en memoria solo hay un trozo. Mismo formato que `sealBytes`, así
 * que lo abren `readSealed` y la rotación. Se escribe en `.part` y se renombra al final; si algo falla no queda nada.
 * `check` recibe los primeros bytes (≥ 16 si los hay) y lanza si el tipo no vale.
 */
export async function writeSealedStream(userId: string, rel: string, body: AsyncIterable<Uint8Array>, opts: { maxBytes: number; tooBig: () => Error; check: (head: Buffer) => void }): Promise<number> {
  const file = userFile(userId, rel);
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", keyBuf(dataKey()), iv);
  await mkdir(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  const fh = await open(part, "w", 0o600);
  let total = 0;
  try {
    let head: Buffer | null = Buffer.alloc(0);
    let pos = HEAD;
    const put = async (b: Uint8Array) => {
      const ct = cipher.update(b);
      for (let off = 0; off < ct.length; ) off += (await fh.write(ct, off, ct.length - off, pos + off)).bytesWritten;
      pos += ct.length;
    };
    for await (const c of body) {
      total += c.length;
      if (total > opts.maxBytes) throw opts.tooBig();
      if (head) {
        head = Buffer.concat([head, c]);
        if (head.length < 16) continue;
        opts.check(head);
        await put(head);
        head = null;
      } else await put(c);
    }
    if (head) {
      opts.check(head);
      await put(head);
    }
    cipher.final();
    await fh.write(Buffer.concat([iv, cipher.getAuthTag()]), 0, HEAD, 0);
    await fh.close();
    await rename(part, file);
    return total;
  } catch (err) {
    await fh.close().catch(() => undefined);
    await rm(part, { force: true });
    throw err;
  }
}

/** Como `readSealed`, pero descifra por trozos sobre un solo búfer (un clip grande no ocupa tres veces su tamaño). */
export async function readSealedLarge(userId: string, rel: string): Promise<Buffer<ArrayBuffer>> {
  const fh = await open(userFile(userId, rel), "r");
  try {
    const size = (await fh.stat()).size - HEAD;
    if (size < 0) throw new Error("Fichero cifrado incompleto");
    const head = Buffer.alloc(HEAD);
    await fh.read(head, 0, HEAD, 0);
    const out = Buffer.from(new ArrayBuffer(size));
    const chunk = Buffer.alloc(CHUNK);
    let last: unknown;
    for (const k of [dataKey(), previousDataKey()]) {
      if (!k) continue;
      const d = createDecipheriv("aes-256-gcm", keyBuf(k), head.subarray(0, IV));
      d.setAuthTag(head.subarray(IV));
      for (let off = 0; off < size; ) {
        const { bytesRead } = await fh.read(chunk, 0, Math.min(CHUNK, size - off), HEAD + off);
        if (!bytesRead) throw new Error("Fichero cifrado incompleto");
        d.update(chunk.subarray(0, bytesRead)).copy(out, off);
        off += bytesRead;
      }
      try {
        d.final(); // sin la etiqueta correcta no se devuelve nada
        return out;
      } catch (err) {
        last = err;
      }
    }
    throw last;
  } finally {
    await fh.close();
  }
}
