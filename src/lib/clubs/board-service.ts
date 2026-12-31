import "server-only";

// v3.26 · Tablón de avisos (el staff escribe, sin respuestas) y coche compartido entre mayores de edad.
import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { localDay } from "@/lib/dates";
import { assertNotRestricted } from "@/lib/privacy/service";
import { prisma } from "@/lib/prisma";

import type { RideInput } from "./events";
import { rideAccessOf } from "./events-service";
import { requireOrgRole } from "./service";

const ALL = ["ADMIN", "COACH", "ATHLETE"] as const;

export async function listNotices(user: CurrentUser, orgId: string) {
  await requireOrgRole(user.id, orgId, [...ALL]);
  const rows = await prisma.orgNotice.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, take: 30 });
  return rows.map((n) => ({ id: n.id, body: n.body, createdAt: n.createdAt.toISOString() }));
}

export async function createNotice(user: CurrentUser, orgId: string, body: string) {
  await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const n = await prisma.orgNotice.create({ data: { orgId, body, createdById: user.id }, select: { id: true } });
  return { id: n.id };
}

export async function deleteNotice(user: CurrentUser, orgId: string, noticeId: string) {
  await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const { count } = await prisma.orgNotice.deleteMany({ where: { id: noticeId, orgId } });
  if (!count) throw new ApiError(404, "No encontrado");
}

/** Miembro activo, mayor de edad y sin tratamiento limitado; el evento es de su club y no ha pasado. */
async function rideContext(user: CurrentUser, orgId: string, eventId: string) {
  const me = await requireOrgRole(user.id, orgId, [...ALL]);
  const ev = await prisma.orgEvent.findFirst({ where: { id: eventId, orgId } });
  if (!ev) throw new ApiError(404, "No encontrado");
  if ((await rideAccessOf(user.id, me.role)) !== "ok") throw new ApiError(403, "El coche compartido es solo para mayores de edad");
  await assertNotRestricted(user.id, "usar el coche compartido");
  if (localDay(ev.startsAt) < localDay(new Date())) throw new ApiError(409, "El evento ya pasó");
  return { me, ev };
}

/** Ofrecer mi coche (o cambiar la oferta). No admite texto libre: nunca se guarda una dirección. */
export async function offerRide(user: CurrentUser, orgId: string, eventId: string, input: RideInput) {
  const { me } = await rideContext(user, orgId, eventId);
  const key = { eventId_driverMemberId: { eventId, driverMemberId: me.id } };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rides:${eventId}`}))`;
    const current = await tx.orgRide.findUnique({ where: key, include: { _count: { select: { passengers: true } } } });
    if (current && input.seats < current._count.passengers) throw new ApiError(409, "Ya van más personas que esas plazas");
    // Quien conduce no ocupa a la vez un asiento en otro coche
    await tx.orgRideSeat.deleteMany({ where: { memberId: me.id, ride: { eventId } } });
    const data = { seats: input.seats, point: input.point, leg: input.leg, departTime: input.departTime ?? null };
    const ride = await tx.orgRide.upsert({ where: key, create: { eventId, driverMemberId: me.id, ...data }, update: data, select: { id: true } });
    return { id: ride.id };
  });
}

/** Retirar un coche: quien conduce o el staff. */
export async function removeRide(user: CurrentUser, orgId: string, eventId: string, rideId: string) {
  const me = await requireOrgRole(user.id, orgId, [...ALL]);
  const ride = await prisma.orgRide.findFirst({ where: { id: rideId, eventId, event: { orgId } } });
  if (!ride || (ride.driverMemberId !== me.id && me.role === "ATHLETE")) throw new ApiError(404, "No encontrado");
  await prisma.orgRide.delete({ where: { id: ride.id } });
}

export async function joinRide(user: CurrentUser, orgId: string, eventId: string, rideId: string) {
  const { me } = await rideContext(user, orgId, eventId);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rides:${eventId}`}))`;
    const ride = await tx.orgRide.findFirst({ where: { id: rideId, eventId }, include: { passengers: true } });
    if (!ride) throw new ApiError(404, "No encontrado");
    if (ride.driverMemberId === me.id) throw new ApiError(409, "Es tu propio coche");
    if (await tx.orgRide.findUnique({ where: { eventId_driverMemberId: { eventId, driverMemberId: me.id } } })) throw new ApiError(409, "Ya ofreces coche para este evento");
    if (ride.passengers.some((p) => p.memberId === me.id)) return;
    if (ride.passengers.length >= ride.seats) throw new ApiError(409, "Ese coche ya está lleno");
    // Un solo coche por evento
    await tx.orgRideSeat.deleteMany({ where: { memberId: me.id, ride: { eventId } } });
    await tx.orgRideSeat.create({ data: { rideId, memberId: me.id } });
  });
}

/** Bajarme de un coche (siempre se puede, aunque el evento haya pasado). */
export async function leaveRide(user: CurrentUser, orgId: string, eventId: string, rideId: string) {
  const me = await requireOrgRole(user.id, orgId, [...ALL]);
  await prisma.orgRideSeat.deleteMany({ where: { rideId, memberId: me.id, ride: { eventId, event: { orgId } } } });
}
