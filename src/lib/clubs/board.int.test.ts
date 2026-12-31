// Integración con BD real (v3.26): lista, aforo y espera, semanales, tablón y coche compartido.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
type U = { id: string; role: "ATHLETE" | "COACH" | "ADMIN" };

describe.skipIf(!HAS_DB)("v3.26 · clubes (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let ev: typeof import("./events-service");
  let board: typeof import("./board-service");
  let club: typeof import("./service");
  const t = testStamp();
  const u: Record<string, U> = {};
  const m: Record<string, string> = {};
  let org: string;
  const wall = (days: number) => `${new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })}T23:59`;
  const eventOf = async (user: U, id: string) => (await ev.listEvents(user, org)).events.find((e) => e.id === id)!;
  const fees = (eventId: string) => prisma.orgFee.findMany({ where: { eventId }, select: { memberId: true } }).then((r) => r.map((f) => f.memberId).sort());

  beforeAll(async () => {
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    ev = await import("./events-service");
    board = await import("./board-service");
    club = await import("./service");
    const born = (years: number) => new Date(Date.UTC(new Date().getUTCFullYear() - years, 0, 1));
    org = (await prisma.organization.create({ data: { name: `V326-${t}` } })).id;
    for (const [k, role, orgRole, age] of [["adm", "COACH", "ADMIN", 0], ["a1", "ATHLETE", "ATHLETE", 25], ["a2", "ATHLETE", "ATHLETE", 25], ["a3", "ATHLETE", "ATHLETE", 15]] as const) {
      u[k] = { id: (await prisma.user.create({ data: { email: `${k}-${t}@test.dev`, name: k, role, passwordHash: "x", ...(age ? { athleteProfile: { create: { birthDate: born(age) } } } : {}) } })).id, role };
      m[k] = (await prisma.orgMember.create({ data: { orgId: org, userId: u[k].id, role: orgRole, status: "ACTIVE" } })).id;
    }
  });
  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: org } });
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("aforo: el segundo «Sí» espera sin cuota; al liberarse entra, se le apunta y se le avisa", async () => {
    const { id } = await ev.createEvent(u.adm, org, { title: "Aforo", startsAt: wall(3), capacity: 1, amount: "5" });
    await ev.respond(u.a1, org, id, "YES");
    await ev.respond(u.a2, org, id, "YES");
    expect(await fees(id)).toEqual([m.a1]);
    expect((await eventOf(u.a1, id)).mySeat).toEqual({ state: "confirmed", position: null });
    const second = await eventOf(u.a2, id);
    expect(second.mySeat).toEqual({ state: "waiting", position: 1 });
    // una atleta nunca recibe nombres ni recuentos
    expect(second.summary).toBeNull();
    expect(second.waiting).toBeNull();
    expect((await eventOf(u.adm, id)).waiting).toEqual(["a2"]);
    expect((await eventOf(u.a3, id)).mySeat?.state).toBe("full");
    await ev.respond(u.a1, org, id, "NO");
    expect(await fees(id)).toEqual([m.a2]);
    expect((await eventOf(u.a2, id)).mySeat?.state).toBe("confirmed");
    expect(await prisma.notificationLog.count({ where: { userId: u.a2.id, key: `event-place:${id}:${m.a2}` } })).toBe(1);
    // subir el aforo mete a quien espera
    await ev.respond(u.a1, org, id, "YES");
    await ev.updateEvent(u.adm, org, id, { capacity: 2 });
    expect(await fees(id)).toEqual([m.a1, m.a2].sort());
  });

  it("semanal: crea la serie; en /clubs cuenta una; borrar desde una quita las siguientes", async () => {
    const before = (await ev.unansweredByClub(u.a1.id)).get(org) ?? 0;
    const { id, count } = await ev.createEvent(u.adm, org, { title: "Semanal", startsAt: wall(5), repeatWeeks: 4 });
    expect(count).toBe(4);
    expect((await ev.unansweredByClub(u.a1.id)).get(org)).toBe(before + 1);
    const { seriesId } = await prisma.orgEvent.findUniqueOrThrow({ where: { id } });
    const rows = await prisma.orgEvent.findMany({ where: { seriesId }, orderBy: { startsAt: "asc" } });
    expect((await ev.deleteEvent(u.adm, org, rows[1].id, "following")).deleted).toBe(3);
    expect(await prisma.orgEvent.count({ where: { seriesId } })).toBe(1);
  });

  it("lista: solo staff y desde el día; porcentaje propio para la atleta; sin lista = sin datos", async () => {
    const past = (await prisma.orgEvent.create({ data: { orgId: org, title: "Ayer", startsAt: new Date(Date.now() - 864e5) } })).id;
    const future = (await ev.createEvent(u.adm, org, { title: "Futuro", startsAt: wall(2) })).id;
    const mark = (present: boolean | null, memberId = m.a1) => ({ marks: [{ memberId, present }] });
    await expect(ev.setAttendance(u.a1, org, past, mark(true))).rejects.toThrow(/no encontrado/i);
    await expect(ev.setAttendance(u.adm, org, future, mark(true))).rejects.toThrow(/a partir del día/);
    await expect(ev.setAttendance(u.adm, org, past, mark(true, m.adm))).rejects.toThrow(/no encontrada/);
    await ev.setAttendance(u.adm, org, past, { marks: [{ memberId: m.a1, present: true }, { memberId: m.a2, present: false }] });
    expect(await ev.attendanceStats(u.a1, org)).toEqual([expect.objectContaining({ memberId: m.a1, pct: 100, total: 1 })]);
    const all = await ev.attendanceStats(u.adm, org);
    expect(all.find((r) => r.memberId === m.a2)?.pct).toBe(0);
    expect(all.find((r) => r.memberId === m.a3)?.pct).toBeNull();
    expect((await eventOf(u.a1, past)).roll).toBeNull();
    await ev.setAttendance(u.adm, org, past, mark(null));
    expect((await ev.attendanceStats(u.a1, org))[0].pct).toBeNull();
  });

  it("tablón: publica el staff, leen los miembros, nadie más", async () => {
    await expect(board.createNotice(u.a1, org, "hola")).rejects.toThrow(/no encontrado/i);
    const { id } = await board.createNotice(u.adm, org, "Mañana a las 19:00");
    expect((await board.listNotices(u.a3, org)).map((n) => n.body)).toEqual(["Mañana a las 19:00"]);
    await expect(board.deleteNotice(u.a1, org, id)).rejects.toThrow(/no encontrado/i);
    await board.deleteNotice(u.adm, org, id);
  });

  it("coche: la menor ni lo ve ni lo usa; plazas sin duplicar; los nombres solo para quien conduce y el staff", async () => {
    const { id } = await ev.createEvent(u.adm, org, { title: "Viaje", startsAt: wall(4) });
    const car = { seats: 1, point: "CLUB" as const, leg: "BOTH" as const };
    const { id: rideId } = await board.offerRide(u.a1, org, id, car);
    await expect(board.offerRide(u.a3, org, id, car)).rejects.toThrow(/mayores de edad/);
    await expect(board.joinRide(u.a3, org, id, rideId)).rejects.toThrow(/mayores de edad/);
    expect((await eventOf(u.a3, id)).rides).toBeNull();
    await board.joinRide(u.a2, org, id, rideId);
    await expect(board.joinRide(u.adm, org, id, rideId)).rejects.toThrow(/lleno/);
    expect((await eventOf(u.a1, id)).rides![0].passengers).toEqual(["a2"]);
    expect((await eventOf(u.a2, id)).rides![0]).toMatchObject({ passengers: null, joined: true, free: 0 });
    await board.leaveRide(u.a2, org, id, rideId);
    expect((await eventOf(u.a2, id)).rides![0].free).toBe(1);
  });

  it("salir del club libera la plaza y avisa a quien esperaba", async () => {
    const { id } = await ev.createEvent(u.adm, org, { title: "Baja", startsAt: wall(6), capacity: 1, amount: "3" });
    await ev.respond(u.a1, org, id, "YES");
    await ev.respond(u.a2, org, id, "YES");
    await club.removeMember(u.a1, org, m.a1);
    expect(await fees(id)).toEqual([m.a2]);
    expect(await prisma.notificationLog.count({ where: { userId: u.a2.id, key: `event-place:${id}:${m.a2}` } })).toBe(1);
  });
});
