import "server-only";

import { z } from "zod";

import { localChat, localConfig, localHealthy, localLimiter } from "@/lib/ai/local";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import { LAB_SOURCES } from "./sources";

/**
 * v3.4 NC1B · Nombres en español de los alimentos de laboratorio. Traducción única con la IA local, como **borrador
 * revisable** (`nameStatus = draft`, el original se conserva en `originalName`). Solo se envían nombres de alimentos del
 * catálogo común (nada de la persona) y **solo al servidor local**: nunca a otro proveedor (`aiFor` no interviene).
 * Sin IA local los nombres se quedan como vienen (`original`).
 */
const BATCH = 25;
const LAB = { source: { in: [...LAB_SOURCES] }, ownerId: null };

const answer = z.object({ items: z.array(z.object({ id: z.string(), es: z.string().trim().min(1).max(120) })) });

const SYSTEM = `Traduces nombres de alimentos de tablas de composición (inglés) al español de España, como en una tabla de composición de alimentos.
Mantén la forma «alimento, variedad, preparación» (p. ej. «Arroz, blanco, cocido»). Nombres cortos y genéricos, sin marcas, sin añadir nada y sin explicaciones.
Si un nombre ya está en español, déjalo igual.`;

const DICT: Record<string, string> = { rice: "arroz", white: "blanco", cooked: "cocido", lentil: "lentejas", lentils: "lentejas", green: "verde", chicken: "pollo", breast: "pechuga", roasted: "asado", egg: "huevo", whole: "entero", raw: "crudo", boiled: "hervidas", fresh: "fresco" };
/** Solo con `LIFEOS_FAKE_AI=1` (tests y E2E): traducción palabra a palabra, determinista. */
export const fakeTranslate = (en: string) => en.replace(/[A-Za-z]+/g, (w) => DICT[w.toLowerCase()] ?? w).replace(/^./, (c) => c.toUpperCase());

export type NamesStatus = { pending: number; draft: number; reviewed: number };

export async function nameCounts(): Promise<Record<string, NamesStatus>> {
  const rows = await prisma.foodProduct.groupBy({ by: ["source", "nameStatus"], where: LAB, _count: true });
  const out: Record<string, NamesStatus> = {};
  for (const r of rows) {
    const o = (out[r.source] ??= { pending: 0, draft: 0, reviewed: 0 });
    if (r.nameStatus === "draft") o.draft += r._count;
    else if (r.nameStatus === "reviewed") o.reviewed += r._count;
    else o.pending += r._count;
  }
  return out;
}

async function translateBatch(names: string[]): Promise<string[]> {
  if (process.env.LIFEOS_FAKE_AI === "1") return names.map(fakeTranslate);
  const cfg = localConfig();
  if (!cfg || !(await localHealthy(cfg))) throw new ApiError(503, "La IA local no está disponible: los nombres se quedan como vienen en la fuente.");
  const schema = { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, es: { type: "string" } }, required: ["id", "es"] } } }, required: ["items"] };
  const r = await localLimiter.run(() =>
    localChat(cfg, { system: SYSTEM, messages: [{ role: "user", text: JSON.stringify({ items: names.map((en, i) => ({ id: String(i), en })) }) }], json: schema, temperature: 0.1 }),
  );
  let parsed: z.infer<typeof answer>;
  try {
    parsed = answer.parse(JSON.parse(r.text));
  } catch {
    throw new ApiError(502, "La IA local no devolvió una traducción válida.");
  }
  const byId = new Map(parsed.items.map((i) => [i.id, i.es.replace(/\s+/g, " ")]));
  return names.map((en, i) => byId.get(String(i)) ?? en);
}

/** Traduce hasta `max` nombres pendientes (en tandas); solo toca los que siguen en `original`. */
export async function translatePendingNames(max = 50): Promise<{ translated: number; pending: number }> {
  let translated = 0;
  while (translated < max) {
    const rows = await prisma.foodProduct.findMany({ where: { ...LAB, OR: [{ nameStatus: "original" }, { nameStatus: null }], originalName: { not: null } }, select: { id: true, originalName: true }, take: Math.min(BATCH, max - translated), orderBy: { id: "asc" } });
    if (!rows.length) break;
    const es = await translateBatch(rows.map((r) => r.originalName!));
    for (const [i, r] of rows.entries()) {
      // Si entretanto la administradora lo ha revisado, no se pisa
      await prisma.foodProduct.updateMany({ where: { id: r.id, OR: [{ nameStatus: "original" }, { nameStatus: null }] }, data: { name: es[i], nameStatus: "draft" } });
    }
    translated += rows.length;
  }
  const pending = await prisma.foodProduct.count({ where: { ...LAB, OR: [{ nameStatus: "original" }, { nameStatus: null }] } });
  return { translated, pending };
}

export const reviewSchema = z.object({ action: z.enum(["accept", "edit", "revert"]), name: z.string().trim().min(1).max(120).optional() });

/** Revisión de un nombre: aceptar el borrador, editarlo (queda revisado) o volver al original. */
export async function reviewName(id: string, input: z.infer<typeof reviewSchema>) {
  const f = await prisma.foodProduct.findFirst({ where: { id, ...LAB }, select: { id: true, name: true, originalName: true } });
  if (!f) throw new ApiError(404, "No encontrado");
  if (input.action === "revert") return prisma.foodProduct.update({ where: { id }, data: { name: f.originalName ?? f.name, nameStatus: "original" }, select: { id: true, name: true, nameStatus: true } });
  if (input.action === "edit") {
    if (!input.name) throw new ApiError(400, "Falta el nombre");
    return prisma.foodProduct.update({ where: { id }, data: { name: input.name, nameStatus: "reviewed" }, select: { id: true, name: true, nameStatus: true } });
  }
  return prisma.foodProduct.update({ where: { id }, data: { nameStatus: "reviewed" }, select: { id: true, name: true, nameStatus: true } });
}

export async function draftNames(limit = 30) {
  return prisma.foodProduct.findMany({ where: { ...LAB, nameStatus: "draft" }, select: { id: true, source: true, name: true, originalName: true }, orderBy: { name: "asc" }, take: limit });
}

export async function referenceOverview() {
  const [counts, versions] = await Promise.all([nameCounts(), prisma.foodProduct.groupBy({ by: ["source", "sourceVersion"], where: LAB, _count: true })]);
  return { counts, versions: versions.map((v) => ({ source: v.source, version: v.sourceVersion, foods: v._count })), drafts: await draftNames() };
}
