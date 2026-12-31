import "server-only";

import { notManaged } from "@/lib/managed/service";

import { access, readFile, writeFile } from "node:fs/promises";

import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { userFile as photoFile } from "@/lib/files/sealed-files";
import { openAny, openBytes, seal, sealBytes } from "@/lib/security/secret-box";

import { dataKey, previousDataKey } from "./data-key";

/**
 * v1.7 · Rotación de claves. Pasos (manual de despliegue):
 *  1. Pon la clave vieja en DATA_ENCRYPTION_KEY_PREVIOUS (y/o TOTP_ENCRYPTION_KEY_PREVIOUS) y una nueva
 *     en DATA_ENCRYPTION_KEY (TOTP_ENCRYPTION_KEY); reinicia. La app lee con las dos.
 *  2. Estado del servidor → «Volver a cifrar»: todo lo cifrado pasa a la clave nueva.
 *  3. Quita las *_PREVIOUS y reinicia.
 * Por lotes, cada fila en su propia escritura: si algo falla a mitad, se puede repetir sin daño.
 */
type Table = { name: string; read: (skip: number) => Promise<Array<{ id: string; data: string | null }>>; write: (id: string, data: string) => Promise<unknown> };

const BATCH = 200;
const tables: Table[] = [
  { name: "ciclo (ajustes)", read: (skip) => prisma.cycleProfile.findMany({ select: { userId: true, data: true }, skip, take: BATCH, orderBy: { userId: "asc" } }).then((r) => r.map((x) => ({ id: x.userId, data: x.data }))), write: (userId, data) => prisma.cycleProfile.update({ where: { userId }, data: { data } }) },
  { name: "ciclo (días)", read: (skip) => prisma.cycleLog.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.cycleLog.update({ where: { id }, data: { data } }) },
  { name: "salud de la mujer", read: (skip) => prisma.womenHealth.findMany({ select: { userId: true, data: true }, skip, take: BATCH, orderBy: { userId: "asc" } }).then((r) => r.map((x) => ({ id: x.userId, data: x.data }))), write: (userId, data) => prisma.womenHealth.update({ where: { userId }, data: { data } }) },
  { name: "registros de salud", read: (skip) => prisma.healthLog.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.healthLog.update({ where: { id }, data: { data } }) },
  { name: "composición corporal", read: (skip) => prisma.bodyComposition.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.bodyComposition.update({ where: { id }, data: { data } }) },
  { name: "bienestar", read: (skip) => prisma.wellbeingLog.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.wellbeingLog.update({ where: { id }, data: { data } }) },
  { name: "claves de IA", read: (skip) => prisma.aiCredential.findMany({ where: { keySealed: { not: null } }, select: { id: true, keySealed: true }, skip, take: BATCH, orderBy: { id: "asc" } }).then((r) => r.map((x) => ({ id: x.id, data: x.keySealed }))), write: (id, data) => prisma.aiCredential.update({ where: { id }, data: { keySealed: data } }) },
  { name: "antropometría", read: (skip) => prisma.bodyMeasure.findMany({ where: { sealed: { not: null } }, select: { id: true, sealed: true }, skip, take: BATCH, orderBy: { id: "asc" } }).then((r) => r.map((x) => ({ id: x.id, data: x.sealed }))), write: (id, data) => prisma.bodyMeasure.update({ where: { id }, data: { sealed: data } }) },
  { name: "entreno sola", read: (skip) => prisma.safetyTrip.findMany({ where: { data: { not: null } }, select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.safetyTrip.update({ where: { id }, data: { data } }) },
  // v3.10.1: tablas cifradas de NC9, NC14, AT5, AT6 y Strava, que la rotación no recorría (lo vigila rotate-coverage.test.ts).
  { name: "biometría (marcadores)", read: (skip) => prisma.biomarkerDef.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.biomarkerDef.update({ where: { id }, data: { data } }) },
  { name: "biometría (valores)", read: (skip) => prisma.biomarkerEntry.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.biomarkerEntry.update({ where: { id }, data: { data } }) },
  { name: "alergias", read: (skip) => prisma.allergyProfile.findMany({ select: { userId: true, data: true }, skip, take: BATCH, orderBy: { userId: "asc" } }).then((r) => r.map((x) => ({ id: x.userId, data: x.data }))), write: (userId, data) => prisma.allergyProfile.update({ where: { userId }, data: { data } }) },
  { name: "notas de la profesional", read: (skip) => prisma.proClientNote.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.proClientNote.update({ where: { id }, data: { data } }) },
  { name: "zonas del control", read: (skip) => prisma.bodyZone.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.bodyZone.update({ where: { id }, data: { data } }) },
  { name: "síntomas del control", read: (skip) => prisma.morningSymptom.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.morningSymptom.update({ where: { id }, data: { data } }) },
  { name: "control de la mañana", read: (skip) => prisma.morningCheck.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.morningCheck.update({ where: { id }, data: { data } }) },
  { name: "dolor de sesión", read: (skip) => prisma.sessionPain.findMany({ select: { id: true, data: true }, skip, take: BATCH, orderBy: { id: "asc" } }), write: (id, data) => prisma.sessionPain.update({ where: { id }, data: { data } }) },
  { name: "Strava (tokens)", read: (skip) => prisma.stravaLink.findMany({ select: { userId: true, tokenSealed: true }, skip, take: BATCH, orderBy: { userId: "asc" } }).then((r) => r.map((x) => ({ id: x.userId, data: x.tokenSealed }))), write: (userId, data) => prisma.stravaLink.update({ where: { userId }, data: { tokenSealed: data } }) },
  { name: "Google Drive (cliente)", read: (skip) => prisma.backupCloudClient.findMany({ select: { id: true, secretSealed: true }, skip, take: BATCH, orderBy: { id: "asc" } }).then((r) => r.map((x) => ({ id: x.id, data: x.secretSealed }))), write: (id, data) => prisma.backupCloudClient.update({ where: { id }, data: { secretSealed: data } }) },
  { name: "Google Drive (copias)", read: (skip) => prisma.backupCloudLink.findMany({ select: { id: true, tokenSealed: true }, skip, take: BATCH, orderBy: { id: "asc" } }).then((r) => r.map((x) => ({ id: x.id, data: x.tokenSealed }))), write: (id, data) => prisma.backupCloudLink.update({ where: { id }, data: { tokenSealed: data } }) },
];

async function rotateTables(list: Table[], keys: [string, string | undefined]) {
  const out: Record<string, { rotated: number; current: number; failed: number }> = {};
  for (const t of list) {
    const r = { rotated: 0, current: 0, failed: 0 };
    for (let skip = 0; ; skip += BATCH) {
      const rows = await t.read(skip);
      for (const row of rows) {
        if (!row.data) continue;
        try {
          const { plaintext, keyIndex } = openAny(row.data, keys);
          if (keyIndex === 0) r.current++;
          else {
            await t.write(row.id, seal(plaintext, keys[0]));
            r.rotated++;
          }
        } catch {
          r.failed++;
        }
      }
      if (rows.length < BATCH) break;
    }
    out[t.name] = r;
  }
  return out;
}

/** Ficheros cifrados (fotos, justificantes): se vuelven a cifrar si solo abren con la clave anterior. */
async function rotateFiles(files: Array<{ userId: string; path: string }>, keys: [string, string | undefined]) {
  const r = { rotated: 0, current: 0, failed: 0 };
  for (const p of files) {
    try {
      const file = photoFile(p.userId, p.path);
      const blob = await readFile(file);
      try {
        openBytes(blob, [keys[0]]);
        r.current++;
      } catch {
        await writeFile(file, sealBytes(openBytes(blob, [keys[1]]), keys[0]), { mode: 0o600 });
        r.rotated++;
      }
    } catch {
      r.failed++;
    }
  }
  return r;
}

/** v3.16 V1 · Uno a uno, como los demás. Los que falten en disco (copia restaurada: no lleva vídeos) no cuentan como fallo. */
export async function rotateThrowVideos() {
  const rows = await prisma.throwVideo.findMany({ where: { readyAt: { not: null }, trashItemId: null }, select: { userId: true, path: true } });
  return rotateFiles(await withoutMissingVideos(rows), [dataKey(), previousDataKey()]);
}

async function withoutMissingVideos<T extends { userId: string; path: string }>(files: T[]): Promise<T[]> {
  const here = await Promise.all(files.map((f) => !f.path.startsWith("throws/") || access(photoFile(f.userId, f.path)).then(() => true, () => false)));
  return files.filter((_, i) => here[i]);
}

export async function reencryptAll() {
  const keys: [string, string | undefined] = [dataKey(), previousDataKey()];
  const data: Record<string, { rotated: number; current: number; failed: number }> = { ...(await rotateTables(tables, keys)), "fotos de lesión": await rotateFiles(await prisma.injuryPhoto.findMany({ select: { userId: true, path: true } }), keys),
    "fotos de progreso": await rotateFiles(await prisma.progressPhoto.findMany({ where: { path: { not: "" } }, select: { userId: true, path: true } }), keys),
    "imágenes de tarjetas": await rotateFiles(await prisma.flashcardImage.findMany({ select: { userId: true, path: true } }), keys),
    justificantes: await rotateFiles(await prisma.receipt.findMany({ select: { userId: true, path: true } }), keys),
    // v3.10.2 · Un movimiento en la papelera ya no tiene filas en `Receipt`, pero sus ficheros siguen en disco 7 días y se recuperan al restaurarlo
    "ficheros en la papelera": await rotateFiles(await withoutMissingVideos(await prisma.trashItem.findMany({ where: { files: { isEmpty: false } }, select: { userId: true, files: true } }).then((r) => r.flatMap((t) => t.files.map((path) => ({ userId: t.userId, path }))))), keys),
    // v3.16 V1 · los de sesiones en la papelera ya van en `TrashItem.files` (arriba)
    "vídeos de lanzamientos": await rotateThrowVideos(),
    "vídeos de ejercicios": await rotateFiles(await prisma.exercise.findMany({ where: { userId: { not: null }, videoPath: { not: null } }, select: { userId: true, videoPath: true } }).then((r) => r.map((e) => ({ userId: e.userId!, path: e.videoPath! }))), keys),
  };
  const totpKey = env().TOTP_ENCRYPTION_KEY;
  const totp = totpKey
    ? await rotateTables(
        [
          {
            name: "2FA",
            read: (skip) => prisma.user.findMany({ where: { ...notManaged, totpSecret: { not: null } }, select: { id: true, totpSecret: true }, skip, take: BATCH, orderBy: { id: "asc" } }).then((r) => r.map((u) => ({ id: u.id, data: u.totpSecret }))),
            write: (id, s) => prisma.user.update({ where: { id }, data: { totpSecret: s } }),
          },
        ],
        [totpKey, env().TOTP_ENCRYPTION_KEY_PREVIOUS],
      )
    : {};
  return { ...data, ...totp };
}
