import { ApiError, enforceRateLimit, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { auditContext, recordEvent } from "@/lib/security/audit";
import { csvResponse, toCsv } from "@/lib/csv";
import { today, toIsoDay } from "@/lib/dates";
import { ownedFicha } from "@/lib/managed/portfolio";
import type { PlanBlock } from "@/lib/planning/plan-import/types";
import { prisma } from "@/lib/prisma";

async function trainingCsv(userId: string) {
  const sessions = await prisma.trainingSession.findMany({
    where: { userId },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    include: {
      track: { select: { modality: true, distanceM: true, movingTimeSec: true, hrAvg: true } },
      technical: { select: { event: true, implementWeightG: true, bestMarkM: true } },
      strength: { select: { tonnageKg: true } },
    },
  });
  return toCsv(
    ["fecha", "tipo", "disciplina", "estado", "titulo", "duracion_min", "rpe", "tss", "metodo_tss", "modalidad", "distancia_m", "tiempo_s", "fc_media", "prueba", "artefacto_g", "mejor_marca_m", "tonelaje_kg", "notas"],
    sessions.map((s) => [
      s.date,
      s.type,
      s.discipline,
      s.status,
      s.title,
      s.durationSec != null ? Math.round(s.durationSec / 6) / 10 : null,
      s.sessionRpe,
      s.tss,
      s.tssMethod,
      s.track?.modality,
      s.track?.distanceM,
      s.track?.movingTimeSec,
      s.track?.hrAvg,
      s.technical?.event,
      s.technical?.implementWeightG,
      s.technical?.bestMarkM,
      s.strength?.tonnageKg,
      s.notes,
    ]),
  );
}

/** Una fila por apunte contable (partida doble): importe + débito / − crédito. */
async function financeCsv(userId: string) {
  const postings = await prisma.posting.findMany({
    where: { transaction: { userId } },
    orderBy: [{ transaction: { date: "asc" } }, { transactionId: "asc" }],
    include: {
      transaction: { select: { id: true, date: true, kind: true, description: true, payee: true } },
      account: { select: { name: true, type: true } },
      category: { select: { name: true } },
    },
  });
  return toCsv(
    ["fecha", "movimiento", "tipo", "descripcion", "beneficiario", "cuenta", "tipo_cuenta", "categoria", "importe_eur", "nota"],
    postings.map((p) => [
      p.transaction.date,
      p.transaction.id,
      p.transaction.kind,
      p.transaction.description,
      p.transaction.payee,
      p.account.name,
      p.account.type,
      p.category?.name,
      p.amountCents / 100,
      p.memo,
    ]),
  );
}

/** v1.8 · Recuperación diaria (sin notas: pueden llevar detalles de salud). */
async function recoveryCsv(userId: string) {
  const rows = await prisma.recoveryMetrics.findMany({ where: { userId }, orderBy: { date: "asc" } });
  return toCsv(
    ["fecha", "sueno_h", "calidad_sueno", "vfc_ms", "fc_reposo", "agujetas", "fatiga", "estres", "animo", "peso_kg", "readiness"],
    rows.map((r) => [r.date, r.sleepHours, r.sleepQuality, r.hrvRmssdMs, r.restingHr, r.doms, r.fatigue, r.stress, r.mood, r.bodyWeightKg, r.readinessScore]),
  );
}

/** v1.8 · Comidas: una fila por alimento. */
async function nutritionCsv(userId: string) {
  const rows = await prisma.macros.findMany({ where: { userId }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], include: { foodProduct: { select: { name: true } } } });
  return toCsv(
    ["fecha", "comida", "alimento", "cantidad_g", "kcal", "proteinas_g", "hidratos_g", "grasas_g", "fibra_g"],
    rows.map((m) => [m.date, m.mealType, m.foodProduct?.name ?? m.customName, m.quantityG, m.kcal, m.proteinG, m.carbsG, m.fatG, m.fiberG]),
  );
}

/** v1.8 · Estudio: bloques de estudio y notas. */
async function studyCsv(userId: string) {
  const [sessions, grades] = await Promise.all([
    prisma.studySession.findMany({ where: { userId }, orderBy: { date: "asc" } }),
    prisma.grade.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
  ]);
  return toCsv(
    ["tipo", "fecha", "asignatura", "minutos", "nota", "creditos", "convocatoria"],
    [
      ...sessions.map((s) => ["estudio", s.date, s.subject, s.minutes, null, null, null]),
      ...grades.map((g) => ["nota", g.createdAt, g.subject, null, g.grade, g.credits, g.term]),
    ],
  );
}

/** v3.11 E11 · Plan día a día: una fila por ejercicio (o por día sin tabla). El texto libre va en su propia fila. */
async function planCsv(userId: string) {
  const days = await prisma.planDay.findMany({ where: { userId }, orderBy: [{ date: "asc" }, { key: "asc" }], include: { meso: { select: { code: true, name: true, status: true } } } });
  return toCsv(
    ["bloque", "nombre_bloque", "estado", "fecha", "semana", "version", "titulo", "duracion_min", "competicion", "ejercicio", "series", "carga", "rir", "descanso", "texto"],
    days.flatMap((d) => {
      const base = [d.meso.code, d.meso.name, d.meso.status === "DRAFT" ? "borrador" : "activo", d.date, d.week, d.variant, d.title, d.durationMin, d.competition];
      const rows = (d.content as PlanBlock[]).flatMap((b) => (b.kind === "table" ? b.rows.map((r) => [...base, r.exercise, r.sets, r.load, r.rir, r.rest, r.how]) : [[...base, null, null, null, null, null, [b.kind === "text" ? b.title : null, b.text].filter(Boolean).join(": ")]]));
      return rows.length ? rows : [[...base, null, null, null, null, null, null]];
    }),
  );
}

const EXPORTS = { training: trainingCsv, plan: planCsv, finance: financeCsv, recovery: recoveryCsv, nutrition: nutritionCsv, study: studyCsv } as const;

/** Lo que se puede exportar de una ficha sin cuenta (el resto de tipos son de la usuaria). */
const FICHA_KINDS = ["training", "plan"];

/**
 * GET /api/export/training | plan | finance… → CSV (Excel/LibreOffice).
 * v3.11 E11 · `?fichaId=` (solo `training` y `plan`): la ficha sin cuenta de esa entrenadora; de otra → 404.
 */
export const GET = route(async (req, ctx: RouteContext<"/api/export/[kind]">) => {
  const user = await requireUser();
  const { kind } = await ctx.params;
  if (!(kind in EXPORTS)) throw new ApiError(404, "Exportación desconocida");
  const fichaId = req.nextUrl.searchParams.get("fichaId");
  if (fichaId !== null) {
    if (!FICHA_KINDS.includes(kind)) throw new ApiError(404, "Exportación desconocida");
    await ownedFicha(user, fichaId);
  }
  await enforceRateLimit(fichaId ? "fichaExport" : "export", user.id);
  const body = await EXPORTS[kind as keyof typeof EXPORTS](fichaId ?? user.id);
  await recordEvent(user.id, "DATA_EXPORTED", auditContext(req.headers), `CSV ${kind}${fichaId ? " · ficha de una atleta sin cuenta" : ""}`);
  return csvResponse(`${fichaId ? "atlenza-ficha" : "lifeos"}-${kind === "training" ? "entrenos" : kind === "plan" ? "plan" : "finanzas"}-${toIsoDay(today())}.csv`, body);
});
