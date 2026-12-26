// Integración con BD real (v3.13 E10): reclamar la ficha. Herencia, borrado, permisos, un solo uso, carreras y abuso.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

describe.skipIf(!process.env.DATABASE_URL)("E10 · reclamar la ficha (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./claim-service");
  let session: typeof import("@/lib/auth/session");
  const t = testStamp();
  const U: Record<string, string> = {};
  let n = 0;
  const coach = (k = "owner") => ({ id: U[k], role: "COACH" }) as Parameters<typeof session.resolveAthleteId>[0];
  const mail = (k: string) => `e10-${k}-${t}@test.dev`;

  /** Ficha con un poco de todo: plan, sesión con serie, marca, notas, enlace del plan y dos cuotas. */
  const ficha = async (alias: string) => {
    const { createManagedAthlete } = await import("./service");
    const id = (await createManagedAthlete(coach(), { alias, category: "Sub-18", notes: "E10NOTA privada", consent: true })).userId;
    const day = new Date(Date.UTC(2026, 9, 5));
    const meso = await prisma.planMeso.create({ data: { userId: id, code: "M1", name: "E10 meso", startDate: day, endDate: day, intro: [], weeks: [], variants: [] } });
    await prisma.planDay.create({ data: { userId: id, mesoId: meso.id, key: "d1", code: "S1", title: "E10 día", date: day, type: "STRENGTH", content: [] } });
    await prisma.trainingSession.create({ data: { userId: id, date: day, type: "STRENGTH", status: "COMPLETED", title: "E10 sesión" } });
    await prisma.personalRecord.create({ data: { userId: id, kind: "TRACK_TIME", trackDistanceM: 100, value: 12.3, achievedOn: day } });
    await prisma.planShare.create({ data: { userId: id, tokenHash: `e10-${t}-${n++}`, expiresAt: new Date(Date.now() + 864e5) } });
    await prisma.managedFee.createMany({ data: [{ coachId: U.owner, userId: id, concept: "E10 pagada", amountCents: 1000, dueDate: day, status: "PAID", paidAt: day }, { coachId: U.owner, userId: id, concept: "E10 pendiente", amountCents: 2000, dueDate: day }] });
    return id;
  };
  const link = async (id: string, days = 7) => (await svc.createClaim(coach(), id, { days })).url.split("#")[1];
  const input = (token: string, x: object = {}) => svc.claimSchema.parse({ token, name: "Persona Real", email: mail(`a${n++}`), password: "contraseña-larga-1", birthDate: "2005-05-05", history: "keep", scopes: ["LOAD", "SESSIONS", "PLANNING", "REPORTS"], canPlan: false, recoveryConsent: false, nutritionConsent: false, terms: true, ...x });
  const fails = (p: Promise<unknown>, status: number) => expect(p).rejects.toMatchObject({ status });

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./claim-service");
    session = await import("@/lib/auth/session");
    for (const k of ["owner", "other"]) U[k] = (await prisma.user.create({ data: { email: mail(k), name: `E10 ${k}`, role: "COACH", passwordHash: "x" } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { managedById: { in: Object.values(U) } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: "e10-", endsWith: `-${t}@test.dev` } } });
  });

  it("quedárselo: mismo histórico, cuenta normal, vínculo ACTIVE con lo elegido y nada de la ficha", async () => {
    const id = await ficha("E10 Hereda");
    const token = await link(id);
    expect(await svc.previewClaim(token)).toMatchObject({ coach: "E10 owner", sessions: 1, plans: 1, marks: 1, tests: 0 });
    expect(JSON.stringify(await svc.previewClaim(token))).not.toMatch(/Hereda|E10NOTA|Sub-18/); // ni alias, ni notas, ni categoría
    const data = input(token);
    const r = await svc.claimFicha(data);
    expect(r.userId).toBe(id);
    const u = await prisma.user.findUniqueOrThrow({ where: { id }, include: { managedProfile: true, athleteProfile: true, managedClaim: true } });
    expect(u).toMatchObject({ managedById: null, email: data.email, name: "Persona Real", role: "ATHLETE", managedProfile: null, managedClaim: null });
    expect(u.athleteProfile?.birthDate?.toISOString().slice(0, 10)).toBe("2005-05-05");
    const { verifyPassword } = await import("@/lib/auth/password");
    expect(await verifyPassword("contraseña-larga-1", u.passwordHash!)).toBe(true);
    expect(await prisma.trainingSession.count({ where: { userId: id } })).toBe(1);
    expect(await prisma.planDay.count({ where: { userId: id } })).toBe(1);
    expect(await prisma.planShare.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.coachAthlete.findMany({ where: { athleteId: id } })).toEqual([expect.objectContaining({ coachId: U.owner, status: "ACTIVE", canPlan: false, scopes: ["LOAD", "SESSIONS", "PLANNING", "REPORTS"] })]);
    // La entrenadora ya no la tiene como ficha: solo el vínculo
    const { ownedFicha, portfolio } = await import("./portfolio");
    await fails(ownedFicha(coach(), id), 404);
    expect((await portfolio(coach())).find((x) => x.id === id)).toMatchObject({ kind: "cuenta", name: "Persona Real" });
    expect(await session.resolveAthleteId(coach(), id, "SESSIONS")).toBe(id);
    for (const s of ["RECOVERY", "NUTRITION"] as const) await fails(session.resolveAthleteId(coach(), id, s), 403);
    await fails(session.resolveAthleteId(coach(), id, "PLANNING", "write"), 403); // sin «puede planificar»
    await fails(session.resolveAthleteId(coach("other"), id, "SESSIONS"), 403);
    expect(await (await import("@/lib/auth/access")).hasAcceptedTerms(id)).toBe(true);
    const purposes = (await prisma.consent.findMany({ where: { userId: id } })).map((c) => c.purpose).sort();
    expect(purposes).toEqual(["COACH", "PRIVACY", "TERMS"]);
    // Un solo uso
    expect(await svc.previewClaim(token)).toBeNull();
    await fails(svc.claimFicha(input(token)), 404);
  });

  it("salud: marcar el ámbito sin su consentimiento aparte se rechaza y no gasta el enlace; con él, da acceso", async () => {
    const id = await ficha("E10 Salud");
    const token = await link(id);
    await fails(svc.claimFicha(input(token, { scopes: ["RECOVERY"] })), 400);
    await fails(svc.claimFicha(input(token, { scopes: ["RECOVERY", "NUTRITION"], recoveryConsent: true })), 400);
    // Consentir sin marcar el ámbito no concede nada
    await svc.claimFicha(input(token, { scopes: ["RECOVERY"], recoveryConsent: true, nutritionConsent: true, canPlan: true }));
    expect(await session.resolveAthleteId(coach(), id, "RECOVERY")).toBe(id);
    await fails(session.resolveAthleteId(coach(), id, "NUTRITION"), 403);
    await fails(session.resolveAthleteId(coach(), id, "SESSIONS"), 403);
    const purposes = (await prisma.consent.findMany({ where: { userId: id } })).map((c) => c.purpose);
    expect(purposes).toContain("COACH_RECOVERY");
    expect(purposes).not.toContain("COACH_NUTRITION");
  });

  it("borrarlo todo: el id de la ficha desaparece de toda la BD y solo quedan las cuotas de la entrenadora", async () => {
    const id = await ficha("E10 Borra");
    const { userId } = await svc.claimFicha(input(await link(id), { history: "erase" }));
    expect(userId).not.toBe(id);
    const cols = await prisma.$queryRaw<Array<{ t: string; c: string }>>`select c.table_name t, c.column_name c from information_schema.columns c join information_schema.tables x using (table_schema, table_name) where c.table_schema = 'public' and x.table_type = 'BASE TABLE' and c.data_type in ('text', 'character varying', 'json', 'jsonb')`;
    expect(cols.length).toBeGreaterThan(500);
    const { Prisma } = await import("@/generated/prisma/client");
    // Los identificadores salen del catálogo de la propia BD; el id buscado va como parámetro
    const q = (x: string) => Prisma.raw(`"${x}"`);
    const parts = cols.map(({ t: table, c }) => Prisma.sql`select ${`${table}.${c}`}::text as w where exists (select 1 from ${q(table)} where position(${id} in ${q(c)}::text) > 0)`);
    expect(await prisma.$queryRaw(Prisma.join(parts, " union all "))).toEqual([]);
    for (const m of ["trainingSession", "planMeso", "personalRecord"] as const) expect(await (prisma[m] as unknown as { count(a: object): Promise<number> }).count({ where: { userId } })).toBe(0);
    expect(await prisma.managedFee.count({ where: { userId, coachId: U.owner, claimedAlias: "E10 Borra" } })).toBe(2);
    expect(await prisma.coachAthlete.count({ where: { athleteId: userId, status: "ACTIVE" } })).toBe(1);
    expect(await prisma.privacyRequest.count({ where: { userId, right: "ERASURE" } })).toBe(1);
  });

  it("cuotas: la entrenadora sigue cobrando, sin alta nueva; la atleta las exporta; otra entrenadora 404", async () => {
    const fees = await import("./fees-service");
    const id = await ficha("E10 Cuota");
    await svc.claimFicha(input(await link(id)));
    const fee = await prisma.managedFee.findFirstOrThrow({ where: { userId: id, concept: "E10 pendiente" } });
    const m = await fees.feesMonth(coach(), "2026-10");
    expect(m.pending.find((f) => f.id === fee.id)).toMatchObject({ alias: "E10 Cuota", fichaId: id });
    await fails(fees.setFichaFeeStatus(coach("other"), id, fee.id, { status: "PAID" }), 404);
    await fees.setFichaFeeStatus(coach(), id, fee.id, { status: "PAID" });
    await fails(fees.acceptFeeIncome(coach(), id, fee.id, { accountId: "x", date: "2026-10-05", description: "Cuota de E10 cuota" }), 400); // el alias tampoco pasa a Finanzas ahora
    await fails(fees.createFichaFee(coach(), id, { concept: "x", amount: "1", dueDate: "2026-10-05" }), 404);
    const { exportAccount } = await import("@/lib/account/service");
    const out = JSON.stringify((await exportAccount(id)) as object);
    expect(out).toContain("feesFromClaimedRecord");
    expect(out).toContain("E10 pendiente");
    expect(out).not.toContain("E10NOTA");
    await prisma.user.update({ where: { id }, data: { processingRestrictedAt: new Date() } });
    await fails(fees.setFichaFeeStatus(coach(), id, fee.id, { status: "PENDING" }), 403);
    await prisma.user.update({ where: { id }, data: { processingRestrictedAt: null } });
    await fees.deleteFichaFee(coach(), id, fee.id);
  });

  it("menores de 14, email ocupado o de ficha: no se crea nada y el enlace sigue valiendo", async () => {
    const id = await ficha("E10 Edad");
    const token = await link(id);
    const y = new Date().getUTCFullYear();
    await fails(svc.claimFicha(input(token, { birthDate: `${y - 13}-01-01` })), 400);
    await fails(svc.claimFicha(input(token, { birthDate: `${y + 1}-01-01` })), 400);
    for (const history of ["keep", "erase"]) await fails(svc.claimFicha(input(token, { email: mail("owner"), history })), 409);
    await fails(svc.claimFicha(input(token, { email: `ficha-x-${t}@fichas.invalid` })), 400);
    expect(await prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({ managedById: U.owner, passwordHash: null });
    expect(await prisma.managedAthlete.count({ where: { userId: id } })).toBe(1);
    expect(await prisma.trainingSession.count({ where: { userId: id } })).toBe(1);
    expect(await svc.previewClaim(token)).not.toBeNull();
    // Campos de más (rol, dueña, id) se rechazan: la cuenta nace siempre ATHLETE
    expect(svc.claimSchema.safeParse({ ...input(token), role: "ADMIN" }).success).toBe(false);
    expect(svc.claimSchema.safeParse({ ...input(token), terms: false }).success).toBe(false);
  });

  it("inventado, caducado, sustituido, anulado, archivada, limitada o entrenadora suspendida → lo mismo (nada)", async () => {
    const id = await ficha("E10 Estados");
    expect(await svc.previewClaim("x")).toBeNull();
    expect(await svc.previewClaim("A".repeat(43))).toBeNull();
    const first = await link(id);
    const token = await link(id);
    expect(await svc.previewClaim(first)).toBeNull(); // crear otro anula el anterior
    expect(await svc.previewClaim(token)).not.toBeNull();
    expect(await svc.previewClaim(token, new Date(Date.now() + 8 * 864e5))).toBeNull();
    const dead = async (on: () => Promise<unknown>, off: () => Promise<unknown>) => {
      await on();
      expect(await svc.previewClaim(token)).toBeNull();
      await fails(svc.claimFicha(input(token)), 404);
      await off();
      expect(await svc.previewClaim(token)).not.toBeNull();
    };
    await dead(() => prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: new Date() } }), () => prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: null } }));
    await dead(() => prisma.user.update({ where: { id }, data: { processingRestrictedAt: new Date() } }), () => prisma.user.update({ where: { id }, data: { processingRestrictedAt: null } }));
    await dead(() => prisma.user.update({ where: { id: U.owner }, data: { suspendedAt: new Date() } }), () => prisma.user.update({ where: { id: U.owner }, data: { suspendedAt: null } }));
    await dead(() => prisma.user.update({ where: { id: U.owner }, data: { role: "ATHLETE" } }), () => prisma.user.update({ where: { id: U.owner }, data: { role: "COACH" } }));
    await fails(svc.revokeClaim(coach("other"), id), 404);
    await svc.revokeClaim(coach(), id);
    expect(await svc.previewClaim(token)).toBeNull();
    // No se puede invitar desde una ficha archivada o limitada, desde una cuenta demo, ni a una ficha ajena
    await fails(svc.createClaim(coach("other"), id, { days: 7 }), 404);
    await fails(svc.createClaim({ id: U.owner, role: "ATHLETE" }, id, { days: 7 }), 403);
    await prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: new Date() } });
    await fails(svc.createClaim(coach(), id, { days: 7 }), 403);
    await prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: null } });
    await prisma.user.update({ where: { id: U.owner }, data: { demoExpiresAt: new Date(Date.now() + 864e5) } });
    await fails(svc.createClaim(coach(), id, { days: 7 }), 403);
    await prisma.user.update({ where: { id: U.owner }, data: { demoExpiresAt: null } });
    // En la BD, solo el hash
    const tk = await link(id);
    expect((await prisma.managedClaim.findUniqueOrThrow({ where: { userId: id } })).tokenHash).not.toContain(tk);
  });

  it("carreras: dos a la vez con el mismo enlace → una cuenta; reclamar y borrar a la vez → nunca se borra la cuenta reclamada", async () => {
    const id = await ficha("E10 Doble");
    const token = await link(id);
    const both = await Promise.allSettled([svc.claimFicha(input(token)), svc.claimFicha(input(token))]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await prisma.coachAthlete.count({ where: { athleteId: id } })).toBe(1);
    const { deleteFicha } = await import("./privacy-service");
    for (let i = 0; i < 4; i++) {
      const f = await ficha(`E10 Carrera ${i}`);
      const tk = await link(f);
      const [c, d] = await Promise.allSettled([svc.claimFicha(input(tk)), deleteFicha(coach(), f, `E10 Carrera ${i}`)]);
      expect([c.status, d.status].filter((s) => s === "fulfilled")).toHaveLength(1);
      expect(await prisma.user.count({ where: { id: f } })).toBe(c.status === "fulfilled" ? 1 : 0);
    }
  });
});
