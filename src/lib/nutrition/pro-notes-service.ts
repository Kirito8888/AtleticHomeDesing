import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { resolveNutritionClient } from "@/lib/nutrition/pro-view";
import { prisma } from "@/lib/prisma";
import { openJson, sealJson } from "@/lib/security/data-key";

/**
 * v3.6 NC14 · Notas privadas de una profesional sobre una clienta. Cifradas (`sealJson`), solo las lee su autora (otra
 * profesional de la misma clienta no ve las suyas) y **la clienta no tiene ninguna ruta para leerlas**. Nunca salen en
 * ninguna exportación (ni la de la clienta ni la de la autora), ni van a la IA, el informe, el PDF o el `.ics`.
 * Exigen el mismo acceso que la vista de nutrición (`resolveNutritionClient`: sin vínculo/otro club → 404, sin ámbito → 403);
 * al perder el acceso quedan guardadas pero inaccesibles.
 */

export const MAX_NOTES_PER_CLIENT = 200;
export const noteSchema = z.object({ text: z.string().trim().min(1, "La nota está vacía").max(2000) });

const view = (n: { id: string; data: string; createdAt: Date; updatedAt: Date }) => ({
  id: n.id,
  text: openJson<{ text: string }>(n.data).text,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

export async function listProNotes(user: CurrentUser, clientId: string) {
  const id = await resolveNutritionClient(user, clientId);
  const rows = await prisma.proClientNote.findMany({ where: { authorId: user.id, clientId: id }, orderBy: { createdAt: "desc" } });
  return rows.map(view);
}

export async function createProNote(user: CurrentUser, clientId: string, input: unknown) {
  const id = await resolveNutritionClient(user, clientId);
  const { text } = noteSchema.parse(input);
  if ((await prisma.proClientNote.count({ where: { authorId: user.id, clientId: id } })) >= MAX_NOTES_PER_CLIENT) throw new ApiError(409, "Has llegado al máximo de notas para esta persona");
  return view(await prisma.proClientNote.create({ data: { authorId: user.id, clientId: id, data: sealJson({ text }) } }));
}

async function own(user: CurrentUser, clientId: string, noteId: string) {
  const id = await resolveNutritionClient(user, clientId);
  const n = await prisma.proClientNote.findFirst({ where: { id: noteId, authorId: user.id, clientId: id }, select: { id: true } });
  if (!n) throw new ApiError(404, "No encontrado");
  return n.id;
}

export async function updateProNote(user: CurrentUser, clientId: string, noteId: string, input: unknown) {
  const id = await own(user, clientId, noteId);
  const { text } = noteSchema.parse(input);
  return view(await prisma.proClientNote.update({ where: { id }, data: { data: sealJson({ text }) } }));
}

export async function deleteProNote(user: CurrentUser, clientId: string, noteId: string) {
  const id = await own(user, clientId, noteId);
  await prisma.proClientNote.delete({ where: { id } });
}
