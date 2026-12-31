import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { localDay } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { notifyOnce } from "@/lib/push/service";

import { splitSeats } from "./club-rules";

type Tx = Prisma.TransactionClient;

async function seatsOf(tx: Tx, eventId: string) {
  const ev = await tx.orgEvent.findUnique({
    where: { id: eventId },
    include: { responses: { where: { answer: "YES", member: { role: "ATHLETE", status: "ACTIVE" } } } },
  });
  return ev ? { ev, ...splitSeats(ev.responses, ev.capacity) } : null;
}

/** Cuotas del evento = atletas con plaza. Solo se crean las que faltan y solo se quitan las que siguen pendientes. */
async function syncFees(tx: Tx, seats: NonNullable<Awaited<ReturnType<typeof seatsOf>>>) {
  const { ev, confirmed } = seats;
  if (!ev.feeCents) return;
  // La cuota de alguien del staff no se toca (nunca se le apunta)
  await tx.orgFee.deleteMany({ where: { eventId: ev.id, status: "PENDING", memberId: { notIn: confirmed }, member: { role: "ATHLETE" } } });
  const have = new Set((await tx.orgFee.findMany({ where: { eventId: ev.id }, select: { memberId: true } })).map((f) => f.memberId));
  const dueDate = new Date(`${localDay(ev.startsAt)}T00:00:00Z`);
  const data = confirmed.filter((id) => !have.has(id)).map((memberId) => ({ orgId: ev.orgId, memberId, eventId: ev.id, concept: ev.title.slice(0, 80), amountCents: ev.feeCents!, dueDate }));
  if (data.length) await tx.orgFee.createMany({ data });
}

/**
 * Cambia algo que afecta a las plazas (respuesta, aforo, miembros) con esos eventos bloqueados, ajusta las cuotas y
 * devuelve, por evento, quién ha pasado de la lista de espera a tener plaza.
 */
export async function reseat(eventIds: string[], mutate: (tx: Tx) => Promise<void>): Promise<Map<string, string[]>> {
  const ids = [...new Set(eventIds)].sort();
  return prisma.$transaction(async (tx) => {
    // Dos toques a la vez no reparten la misma plaza ni duplican la cuota (orden fijo: sin interbloqueos)
    for (const id of ids) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`event:${id}`}))`;
    const waited = new Map<string, Set<string>>();
    for (const id of ids) waited.set(id, new Set((await seatsOf(tx, id))?.waiting ?? []));
    await mutate(tx);
    const promoted = new Map<string, string[]>();
    for (const id of ids) {
      const after = await seatsOf(tx, id);
      if (!after) continue;
      await syncFees(tx, after);
      promoted.set(
        id,
        after.confirmed.filter((m) => waited.get(id)!.has(m)),
      );
    }
    return promoted;
  });
}

export async function notifyAll(promoted: Map<string, string[]>): Promise<void> {
  for (const [eventId, ids] of promoted) await notifyPromoted(eventId, ids);
}

/** Eventos futuros en los que la persona dice «Sí»: al salir del club o cambiar de rol, su plaza se libera. */
export async function futureYesEvents(memberId: string): Promise<string[]> {
  const rows = await prisma.orgEventResponse.findMany({ where: { memberId, answer: "YES", event: { startsAt: { gt: new Date() } } }, select: { eventId: true } });
  return rows.map((r) => r.eventId);
}

/** Aviso «ya tienes plaza»: solo club, título, fecha y hora. Una vez por evento y persona; nunca con el tratamiento limitado. */
export async function notifyPromoted(eventId: string, memberIds: string[]): Promise<void> {
  if (!memberIds.length) return;
  const ev = await prisma.orgEvent.findUnique({ where: { id: eventId }, select: { title: true, startsAt: true, org: { select: { id: true, name: true } } } });
  if (!ev || ev.startsAt <= new Date()) return;
  const members = await prisma.orgMember.findMany({ where: { id: { in: memberIds }, status: "ACTIVE", user: { processingRestrictedAt: null } }, select: { id: true, userId: true } });
  const when = formatDateTime(ev.startsAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  for (const m of members) {
    await notifyOnce(m.userId, `event-place:${eventId}:${m.id}`, {
      title: `${ev.org.name} · ya tienes plaza`.slice(0, 120),
      body: `Se ha liberado una plaza en «${ev.title}» (${when}). Si no vas, cambia tu respuesta.`,
      url: `/clubs/${ev.org.id}`,
      tag: `event-place-${eventId}`,
    }).catch(() => false);
  }
}
