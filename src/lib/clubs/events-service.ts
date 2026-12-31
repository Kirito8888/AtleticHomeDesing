import "server-only";

import { randomUUID } from "node:crypto";

import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { addDays, localDay, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

import { ATTENDANCE_DAYS, attendanceRate, type RideAccess, rideAccess, splitSeats, weeklyWalls } from "./club-rules";
import { attendanceSummary, type AttendanceInput, type EventCreate, madridWallToInstant, type Rsvp } from "./events";
import { parseAmount } from "./fees";
import { remindedCount } from "./event-reminders-service";
import { notifyAll, notifyPromoted, reseat } from "./seats-service";
import { requireOrgRole } from "./service";

const isPast = (startsAt: Date, now = new Date()) => localDay(startsAt) < localDay(now);

/** Cualquier miembro ACTIVE del club; si no, 404 (no se revela si el club existe). */
const requireMember = (userId: string, orgId: string) => requireOrgRole(userId, orgId, ["ADMIN", "COACH", "ATHLETE"]);

/**
 * Eventos recientes y próximos. Una atleta ve SOLO su respuesta, su cuota, su plaza y su asistencia (ni nombres ni
 * recuentos de las demás: Puerta 0.5, menores). El staff ve el resumen con nombres. El coche compartido, solo entre
 * mayores de edad (`rideAccess`).
 */
export async function listEvents(user: CurrentUser, orgId: string) {
  const me = await requireMember(user.id, orgId);
  const staff = me.role !== "ATHLETE";
  const [events, members, access] = await Promise.all([
    prisma.orgEvent.findMany({
      // El staff ve dos semanas atrás para poder pasar lista con retraso
      where: { orgId, startsAt: { gte: addDays(today(), staff ? -14 : -7) } },
      orderBy: { startsAt: "asc" },
      include: {
        responses: true,
        attendance: staff ? true : { where: { memberId: me.id } },
        fees: { where: { memberId: me.id }, select: { id: true, status: true, paidAt: true, amountCents: true } },
        rides: { orderBy: { createdAt: "asc" }, include: { passengers: { orderBy: { createdAt: "asc" } } } },
      },
    }),
    prisma.orgMember.findMany({
      where: { orgId, status: "ACTIVE" },
      include: { user: { select: { name: true, email: true, processingRestrictedAt: true } } },
      orderBy: { createdAt: "asc" },
    }),
    rideAccessOf(user.id, me.role),
  ]);
  const nameOf = new Map(members.map((m) => [m.id, m.user.name ?? (staff ? m.user.email : "Sin nombre")]));
  const athletes = new Set(members.filter((m) => m.role === "ATHLETE").map((m) => m.id));
  const roster = members.map((m) => ({ id: m.id, name: nameOf.get(m.id)! }));
  const reminded = staff ? await remindedCount(events.map((e) => e.id)) : null;
  const now = new Date();
  const todayIso = localDay(now);
  return {
    role: me.role,
    rideAccess: access,
    events: events.map((e) => {
      const { confirmed, waiting } = splitSeats(
        e.responses.filter((r) => r.answer === "YES" && athletes.has(r.memberId)),
        e.capacity,
      );
      const myAnswer = (e.responses.find((r) => r.memberId === me.id)?.answer ?? null) as Rsvp | null;
      const past = isPast(e.startsAt, now);
      const waitPos = waiting.indexOf(me.id);
      return {
        id: e.id,
        title: e.title,
        startsAt: e.startsAt.toISOString(),
        location: e.location,
        feeCents: e.feeCents,
        capacity: e.capacity,
        seriesId: e.seriesId,
        past,
        myAnswer,
        myFee: e.fees[0] ? { id: e.fees[0].id, status: e.fees[0].status, paidAt: e.fees[0].paidAt?.toISOString().slice(0, 10) ?? null } : null,
        /** Solo de la propia persona: con plaza, en espera (puesto) o completo para quien aún no dice «Sí». */
        mySeat:
          e.capacity == null || staff
            ? null
            : waitPos >= 0
              ? { state: "waiting" as const, position: waitPos + 1 }
              : confirmed.includes(me.id)
                ? { state: "confirmed" as const, position: null }
                : confirmed.length >= e.capacity
                  ? { state: "full" as const, position: null }
                  : null,
        myAttendance: e.attendance.find((a) => a.memberId === me.id)?.present ?? null,
        reminded: reminded?.get(e.id) ?? null,
        summary: staff ? attendanceSummary(e.responses, roster) : null,
        waiting: staff ? waiting.map((id) => nameOf.get(id)!) : null,
        /** Lista para pasar: atletas sin tratamiento limitado; desde el día del evento. */
        roll:
          staff && localDay(e.startsAt) <= todayIso
            ? members
                .filter((m) => m.role === "ATHLETE" && !m.user.processingRestrictedAt)
                .map((m) => ({
                  memberId: m.id,
                  name: nameOf.get(m.id)!,
                  saidYes: confirmed.includes(m.id),
                  present: e.attendance.find((a) => a.memberId === m.id)?.present ?? null,
                }))
            : null,
        rides:
          access === "ok"
            ? e.rides.map((r) => {
                const mine = r.driverMemberId === me.id;
                return {
                  id: r.id,
                  driver: nameOf.get(r.driverMemberId) ?? "Sin nombre",
                  mine,
                  joined: r.passengers.some((p) => p.memberId === me.id),
                  free: Math.max(0, r.seats - r.passengers.length),
                  seats: r.seats,
                  point: r.point,
                  leg: r.leg,
                  departTime: r.departTime,
                  // Los nombres de quien va solo los ven quien conduce y el staff
                  passengers: mine || staff ? r.passengers.map((p) => nameOf.get(p.memberId) ?? "Sin nombre") : null,
                };
              })
            : null,
      };
    }),
  };
}

export async function rideAccessOf(userId: string, role: "ADMIN" | "COACH" | "ATHLETE"): Promise<RideAccess> {
  const profile = await prisma.athleteProfile.findUnique({ where: { userId }, select: { birthDate: true } });
  return rideAccess(role, profile?.birthDate ? toIsoDay(profile.birthDate) : null, localDay(new Date()));
}

/** Porcentaje de asistencia de los últimos 90 días: el staff ve el de cada atleta; una atleta, solo el suyo. */
export async function attendanceStats(user: CurrentUser, orgId: string) {
  const me = await requireMember(user.id, orgId);
  const staff = me.role !== "ATHLETE";
  const members = await prisma.orgMember.findMany({
    where: { orgId, status: "ACTIVE", role: "ATHLETE", ...(staff ? { user: { processingRestrictedAt: null } } : { id: me.id }) },
    select: {
      id: true,
      user: { select: { name: true, email: true } },
      // Sin tope superior: la lista de un evento de hoy se pasa antes de su hora (nunca antes de su día)
      attendances: { where: { event: { orgId, startsAt: { gte: addDays(today(), -ATTENDANCE_DAYS) } } }, select: { present: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return members.map((m) => ({ memberId: m.id, name: m.user.name ?? m.user.email, ...attendanceRate(m.attendances) }));
}

/** Pasar lista: solo staff, desde el día del evento y solo a atletas activas sin tratamiento limitado. */
export async function setAttendance(user: CurrentUser, orgId: string, eventId: string, input: AttendanceInput) {
  await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const ev = await prisma.orgEvent.findFirst({ where: { id: eventId, orgId } });
  if (!ev) throw new ApiError(404, "No encontrado");
  if (localDay(ev.startsAt) > localDay(new Date())) throw new ApiError(409, "La lista se pasa a partir del día del evento");
  const ids = [...new Set(input.marks.map((m) => m.memberId))];
  const ok = await prisma.orgMember.count({ where: { id: { in: ids }, orgId, role: "ATHLETE", status: "ACTIVE", user: { processingRestrictedAt: null } } });
  if (ok !== ids.length) throw new ApiError(404, "Atleta no encontrada en este club");
  await prisma.$transaction(
    input.marks.map((m) =>
      m.present === null
        ? prisma.orgAttendance.deleteMany({ where: { eventId, memberId: m.memberId } })
        : prisma.orgAttendance.upsert({
            where: { eventId_memberId: { eventId, memberId: m.memberId } },
            create: { eventId, memberId: m.memberId, present: m.present, markedById: user.id },
            update: { present: m.present, markedById: user.id },
          }),
    ),
  );
  return { saved: ids.length };
}

export async function createEvent(user: CurrentUser, orgId: string, input: EventCreate) {
  const me = await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const feeCents = input.amount ? parseAmount(input.amount) : null;
  if (feeCents && me.role !== "ADMIN") throw new ApiError(403, "Solo la administración del club pone una cuota");
  const weeks = input.repeatWeeks ?? 1;
  const starts = weeklyWalls(input.startsAt, weeks).map(madridWallToInstant);
  if (starts.some((d) => !d)) throw new ApiError(422, "Fecha y hora no válidas");
  const seriesId = weeks > 1 ? randomUUID() : null;
  const data = (starts as Date[]).map((startsAt) => ({
    orgId,
    title: input.title,
    startsAt,
    location: input.location || null,
    feeCents,
    capacity: input.capacity ?? null,
    seriesId,
    createdById: user.id,
  }));
  const [first] = await prisma.orgEvent.createManyAndReturn({ data, select: { id: true } });
  return { id: first.id, count: data.length };
}

export async function updateEvent(user: CurrentUser, orgId: string, eventId: string, input: { title?: string; startsAt?: string; location?: string | null; capacity?: number | null }) {
  await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const ev = await prisma.orgEvent.findFirst({ where: { id: eventId, orgId } });
  if (!ev) throw new ApiError(404, "No encontrado");
  const startsAt = input.startsAt ? madridWallToInstant(input.startsAt) : undefined;
  if (input.startsAt && !startsAt) throw new ApiError(422, "Fecha y hora no válidas");
  const data = { title: input.title, startsAt: startsAt ?? undefined, location: input.location, capacity: input.capacity };
  await notifyAll(await reseat([ev.id], async (tx) => void (await tx.orgEvent.update({ where: { id: ev.id }, data }))));
  return { id: ev.id };
}

/**
 * Borra el evento (o ese y los siguientes de su serie) con sus respuestas; las cuotas aún PENDIENTES nacidas de él se
 * anulan, las pagadas se conservan.
 */
export async function deleteEvent(user: CurrentUser, orgId: string, eventId: string, scope: "one" | "following" = "one") {
  await requireOrgRole(user.id, orgId, ["ADMIN", "COACH"]);
  const ev = await prisma.orgEvent.findFirst({ where: { id: eventId, orgId } });
  if (!ev) throw new ApiError(404, "No encontrado");
  const where = scope === "following" && ev.seriesId ? { orgId, seriesId: ev.seriesId, startsAt: { gte: ev.startsAt } } : { id: ev.id };
  const ids = (await prisma.orgEvent.findMany({ where, select: { id: true } })).map((e) => e.id);
  await prisma.$transaction([prisma.orgFee.deleteMany({ where: { eventId: { in: ids }, status: "PENDING" } }), prisma.orgEvent.deleteMany({ where: { id: { in: ids } } })]);
  return { deleted: ids.length };
}

/**
 * Responde (o cambia la respuesta) en 1 toque. Con importe, «Sí» de una atleta CON PLAZA apunta una cuota PENDIENTE
 * (sin cobro); pasar a «No/Quizá» la quita solo si sigue pendiente. Con aforo completo, «Sí» entra en lista de espera
 * y, al quedar una plaza libre, pasa solo quien lleva más tiempo esperando.
 */
export async function respond(user: CurrentUser, orgId: string, eventId: string, answer: Rsvp) {
  const me = await requireMember(user.id, orgId);
  const ev = await prisma.orgEvent.findFirst({ where: { id: eventId, orgId } });
  if (!ev) throw new ApiError(404, "No encontrado");
  if (isPast(ev.startsAt)) throw new ApiError(409, "El evento ya pasó");
  const promoted = await reseat([ev.id], async (tx) => {
    const prev = await tx.orgEventResponse.findUnique({ where: { eventId_memberId: { eventId, memberId: me.id } } });
    // Repetir «Sí» no pierde el puesto en la cola
    const yesAt = answer !== "YES" ? null : prev?.answer === "YES" ? (prev.yesAt ?? prev.updatedAt) : new Date();
    await tx.orgEventResponse.upsert({
      where: { eventId_memberId: { eventId, memberId: me.id } },
      create: { eventId, memberId: me.id, answer, yesAt },
      update: { answer, yesAt },
    });
  });
  await notifyPromoted(
    ev.id,
    (promoted.get(ev.id) ?? []).filter((id) => id !== me.id),
  );
  return { answer };
}

/** Eventos futuros sin responder por club (para el aviso de /clubs). De cada serie semanal cuenta solo el próximo. */
export async function unansweredByClub(userId: string): Promise<Map<string, number>> {
  const rows = await prisma.orgEvent.findMany({
    where: { startsAt: { gte: addDays(today(), -1) }, org: { members: { some: { userId, status: "ACTIVE" } } } },
    select: { orgId: true, startsAt: true, seriesId: true, responses: { where: { member: { userId } }, select: { id: true } } },
    orderBy: { startsAt: "asc" },
  });
  const out = new Map<string, number>();
  const seen = new Set<string>();
  const now = new Date();
  for (const r of rows) {
    if (isPast(r.startsAt, now)) continue;
    if (r.seriesId) {
      if (seen.has(r.seriesId)) continue;
      seen.add(r.seriesId);
    }
    if (!r.responses.length) out.set(r.orgId, (out.get(r.orgId) ?? 0) + 1);
  }
  return out;
}
