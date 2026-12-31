import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { studyStorageUsage } from "@/lib/ai/rag";
import { ApiError } from "@/lib/api";
import { readSealed, removeSealed, sniffFile, writeSealed } from "@/lib/files/sealed-files";
import { formatBytes } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { checkQuota } from "@/lib/study/quota";

export const CARD_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1600;
const MAX_PIXELS = 60_000_000;

export const imageSha = (buf: Uint8Array) => createHash("sha256").update(buf).digest("hex");

/** Se vuelve a codificar siempre: fuera metadatos (ubicación, móvil) y cualquier cosa escondida en el fichero. */
async function recode(buf: Buffer) {
  const mime = sniffFile(buf);
  const gif = buf.subarray(0, 4).toString("latin1") === "GIF8";
  if (!gif && (!mime || !mime.startsWith("image/"))) throw new ApiError(415, "La imagen tiene que ser JPG, PNG, WebP o GIF");
  try {
    const { default: sharp } = await import("sharp");
    const { data, info } = await sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ApiError(422, "La imagen no se puede procesar");
  }
}

/** Guarda una imagen cifrada y devuelve su id. La misma imagen no se guarda dos veces. Cuenta en el espacio de los apuntes. */
export async function storeCardImage(userId: string, bytes: Uint8Array): Promise<string> {
  if (bytes.length > CARD_IMAGE_BYTES) throw new ApiError(413, `La imagen ocupa demasiado (máx. ${formatBytes(CARD_IMAGE_BYTES)})`);
  const sourceSha = imageSha(bytes);
  const same = { userId_sourceSha: { userId, sourceSha } };
  const known = await prisma.flashcardImage.findUnique({ where: same, select: { id: true } });
  if (known) return known.id;
  const img = await recode(Buffer.from(bytes));
  const path = `cards/${randomUUID()}.webp.enc`;
  await writeSealed(userId, path, img.data);
  try {
    const id = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`study-quota:${userId}`}))`;
      const again = await tx.flashcardImage.findUnique({ where: same, select: { id: true } });
      if (again) return { id: again.id, mine: false };
      const { used, limit } = await studyStorageUsage(userId, tx);
      if (!checkQuota(used, img.data.length, limit).ok) throw new ApiError(413, `Superarías tu límite de ${formatBytes(limit)} de Estudio (usas ${formatBytes(used)}). Borra apuntes o imágenes de tarjetas.`);
      const row = await tx.flashcardImage.create({ data: { userId, path, mime: "image/webp", bytes: img.data.length, width: img.width, height: img.height, sourceSha }, select: { id: true } });
      return { id: row.id, mine: true };
    });
    if (!id.mine) await removeSealed(userId, [path]);
    return id.id;
  } catch (err) {
    await removeSealed(userId, [path]);
    throw err;
  }
}

/** La ve su dueña y quien tenga compartido un mazo que la usa; para los demás no existe. */
export async function readCardImage(userId: string, id: string) {
  const shared = { deck: { shares: { some: { userId } } } };
  const img = await prisma.flashcardImage.findFirst({
    where: { id, OR: [{ userId }, { notes: { some: shared } }, { fronts: { some: shared } }, { backs: { some: shared } }] },
    select: { userId: true, path: true, mime: true },
  });
  if (!img) throw new ApiError(404, "Imagen no encontrada");
  try {
    return { mime: img.mime, bytes: await readSealed(img.userId, img.path) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new ApiError(404, "Imagen no encontrada");
    throw err;
  }
}

const unused = { notes: { none: {} }, fronts: { none: {} }, backs: { none: {} } };

/** Borra las imágenes que ya no usa ninguna tarjeta (tras borrar una tarjeta, una nota o un mazo). */
export async function dropUnusedImages(ids: Array<string | null | undefined>) {
  const wanted = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!wanted.length) return;
  await drop({ id: { in: wanted } });
}

async function drop(where: object): Promise<number> {
  const rows = await prisma.flashcardImage.findMany({ where: { ...where, ...unused }, select: { id: true, userId: true, path: true } });
  let n = 0;
  for (const r of rows) {
    // La condición se repite al borrar: si entretanto otra tarjeta la usa, se queda
    const { count } = await prisma.flashcardImage.deleteMany({ where: { id: r.id, ...unused } });
    if (count) await removeSealed(r.userId, [r.path]);
    n += count;
  }
  return n;
}

/** Limpieza diaria: imágenes subidas cuya tarjeta no llegó a guardarse. */
export const purgeOrphanCardImages = (now = new Date()) => drop({ createdAt: { lt: new Date(now.getTime() - 24 * 3600_000) } });
