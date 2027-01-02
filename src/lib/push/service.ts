import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { type PushMessage, sendPush, type SendResult, type VapidKeys } from "@/lib/push/send";
import { inQuietHours, isUrgent } from "@/lib/push/quiet";
import { readPrefs } from "@/lib/rules/prefs";
import { sendTelegram } from "@/lib/admin/telegram";
import { log } from "@/lib/log";

import { unreadCount } from "./inbox";

export function vapidKeys(): VapidKeys | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env();
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
    ? { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT }
    : null;
}

export const pushConfigured = () => vapidKeys() != null;

export async function saveSubscription(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
  // Un endpoint pertenece a un solo navegador: si cambia de usuario (otra cuenta en
  // el mismo móvil), pasa al nuevo usuario.
  return prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) },
    select: { id: true },
  });
}

export async function removeSubscription(userId: string, endpoint: string) {
  const { count } = await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return count;
}

type Sender = (target: { endpoint: string; p256dh: string; auth: string }, msg: PushMessage, vapid: VapidKeys) => Promise<SendResult>;

/**
 * Envía a todos los dispositivos del usuario. Las suscripciones que el servicio
 * de push da por muertas (404/410) se borran. Nunca lanza: una notificación no
 * debe romper la operación que la provoca.
 */
export async function sendToUser(userId: string, msg: PushMessage, send: Sender = sendPush, opts: { logged?: boolean; logId?: string } = {}) {
  // v1.8 · Centro de notificaciones: todo lo que se envía queda en la bandeja de la app
  let logId = opts.logId;
  if (!opts.logged) {
    logId = (await prisma.notificationLog.create({ data: { userId, key: `inbox:${randomUUID()}`, title: msg.title.slice(0, 120), body: msg.body?.slice(0, 500) ?? null, url: msg.url ?? null }, select: { id: true } }).catch(() => null))?.id;
  }
  // v3.22 · Número del icono: lo sin leer, contando este aviso
  const unread = await unreadCount(userId).catch(() => null);
  if (unread !== null) msg = { ...msg, unread };
  // Las urgentes no se posponen
  if (logId && !isUrgent(msg.tag)) msg = { ...msg, logId };
  // v1.8 · Horas de silencio (salvo seguridad y «entreno sola»): queda en la bandeja, sin push ni Telegram
  if (!isUrgent(msg.tag)) {
    const p = await prisma.athleteProfile.findUnique({ where: { userId }, select: { prefs: true } }).catch(() => null);
    if (inQuietHours(new Date(), readPrefs(p?.prefs).quietHours)) return { sent: 0, removed: 0 };
  }
  // v1.10 · También por Telegram si la persona lo vinculó
  const telegram = await sendUserTelegram(userId, msg);
  const vapid = vapidKeys();
  if (!vapid) return { sent: 0, removed: 0, telegram };
  let sent = 0;
  let removed = 0;
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    for (const s of subs) {
      const r = await send(s, msg, vapid);
      if (r.ok) {
        sent++;
        await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastSuccessAt: new Date() } });
      } else if (r.gone) {
        removed++;
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      } else {
        log.warn("push: envío fallido", { job: "push", status: r.status ?? 0 });
      }
    }
  } catch (err) {
    log.error("push", { job: "push", err });
  }
  return { sent, removed, telegram };
}

/** Avisos con datos de salud (regla, citas médicas, peso): por Telegram solo un texto genérico. También pospuestos. */
const SENSITIVE = /^(snooze-)?(period|appt-|weigh|cycle|health|injury)/;
export const telegramText = (msg: PushMessage) =>
  msg.tag && SENSITIVE.test(msg.tag) ? "Atlenza: tienes un aviso nuevo. Ábrelo en la app." : [msg.title, msg.body].filter(Boolean).join("\n").slice(0, 1000);

async function sendUserTelegram(userId: string, msg: PushMessage): Promise<boolean> {
  try {
    const link = await prisma.telegramLink.findUnique({ where: { userId }, select: { chatId: true, enabled: true } });
    if (!link?.enabled) return false;
    return await sendTelegram(link.chatId, telegramText(msg));
  } catch {
    return false;
  }
}

/**
 * Notificación de una sola vez por clave (p. ej. "digest:2026-10-06"): primero se
 * anota y después se envía, así dos ejecuciones simultáneas no la duplican.
 */
export async function notifyOnce(userId: string, key: string, msg: PushMessage, send?: Sender): Promise<boolean> {
  let logId: string;
  try {
    logId = (await prisma.notificationLog.create({ data: { userId, key, title: msg.title.slice(0, 120), body: msg.body?.slice(0, 500) ?? null, url: msg.url ?? null }, select: { id: true } })).id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return false; // ya enviada
    throw err;
  }
  await sendToUser(userId, msg, send, { logged: true, logId });
  return true;
}

/** v1.8 · «Recordar en 1 h»: la notificación vuelve a llegar a esa hora (y queda como no leída). */
export async function snoozeNotification(userId: string, id: string, minutes = 60, now = new Date()) {
  const r = await prisma.notificationLog.updateMany({ where: { id, userId, title: { not: null } }, data: { snoozeUntil: new Date(now.getTime() + minutes * 60_000), readAt: new Date() } });
  return r.count > 0;
}

/** El aviso pospuesto conserva si era de salud: por su clave o, si nació sin ella (`inbox:`), por la pantalla que abre. */
const snoozeTag = (n: { id: string; key: string; url: string | null }) =>
  `snooze-${/^(period|appt|weigh|session-pain|impact|monday-check)/.test(n.key) || n.url?.startsWith("/recovery") ? "health-" : ""}${n.id}`;

/** Reenvía las pospuestas que ya han vencido. Lo llama el scheduler cada 5 min. */
export async function runSnoozedJob(now = new Date(), send?: Sender): Promise<number> {
  const due = await prisma.notificationLog.findMany({ where: { snoozeUntil: { lte: now } }, take: 200, select: { id: true, userId: true, key: true, title: true, body: true, url: true } });
  for (const n of due) {
    // Primero se quita la marca: dos pasadas a la vez no la duplican
    const claimed = await prisma.notificationLog.updateMany({ where: { id: n.id, snoozeUntil: { not: null } }, data: { snoozeUntil: null, readAt: null, sentAt: now } });
    if (!claimed.count) continue;
    await sendToUser(n.userId, { title: n.title ?? "Atlenza", body: n.body ?? "", url: n.url ?? undefined, tag: snoozeTag(n) }, send, { logged: true, logId: n.id });
  }
  return due.length;
}
