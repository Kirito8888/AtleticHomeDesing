import "server-only";
import { LIMITS } from "@/lib/rate-limit";
import { rateLimitPersistent } from "@/lib/rate-limit-db";
import { rm } from "node:fs/promises";
import path from "node:path";

import { ApiError } from "@/lib/api";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { verifyLogin } from "@/lib/auth/passkey";
import { verifySecondFactor } from "@/lib/security/totp";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { env } from "@/lib/env";
import { getCycle } from "@/lib/health/cycle-service";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { dataKeyConfigured, openJson } from "@/lib/security/data-key";
import { type AuditContext, recordEvent } from "@/lib/security/audit";
import { listBodyComposition } from "@/lib/health/isak-service";
import { getWomen } from "@/lib/health/women-service";
import { recordConsent } from "@/lib/privacy/service";
import { localDay, toIsoDay } from "@/lib/dates";
import { EXPORT_MODULE_KEYS, type ExportSelection, shapeExport } from "./export-modules";
import { exportBiomarkers } from "@/lib/health/biomarker-service";
import { exportThrowVideos } from "@/lib/training/throw-video-service";
import { exportWrittenVideoComments } from "@/lib/training/throw-video-share-service";
import { exportMeasures, exportProgressPhotos } from "@/lib/recovery/body-measures-service";
import { exportMorning } from "@/lib/recovery/morning-service";
import { exportSessionPain } from "@/lib/recovery/session-pain-service";
import { exportAllergies } from "@/lib/nutrition/allergy-service";
import { listWellbeing } from "@/lib/recovery/wellbeing-service";

/** Re-autenticación para operaciones sensibles. Limitada para no servir de oráculo de fuerza bruta. */
export async function verifyCurrentPassword(userId: string, password: string): Promise<void> {
  if (!(await rateLimitPersistent(`passwordCheck:${userId}`, LIMITS.passwordCheck.limit, LIMITS.passwordCheck.windowMs)).ok) throw new ApiError(429, "Demasiados intentos. Espera unos minutos.");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    throw new ApiError(403, "La contraseña actual no es correcta");
  }
}

async function verifyProof(userId: string, proof: SecondFactorProof): Promise<boolean> {
  const r = await rateLimitPersistent(`reauth:${userId}`, LIMITS.reauth.limit, LIMITS.reauth.windowMs);
  if (!r.ok) throw new ApiError(429, "Demasiados intentos. Espera unos minutos.");
  if (proof.passkey) {
    return (await verifyLogin(proof.passkey.challengeId, proof.passkey.response, proof.origin, userId)) === userId;
  }
  if (!proof.code) return false;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, totpSecret: true, totpLastStep: true } });
  return u ? (await verifySecondFactor(u, proof.code)) !== false : false;
}

/** Cambia la contraseña e invalida todas las sesiones abiertas (incluida la actual). */
export async function changePassword(userId: string, currentPassword: string, newPassword: string, ctx: AuditContext = {}) {
  await verifyCurrentPassword(userId, currentPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null },
  });
  await recordEvent(userId, "PASSWORD_CHANGED", ctx);
}

/** Mensaje único al cambiar el email con 2FA: no dice si falló la contraseña o el segundo factor. */
export const REAUTH_FAILED = "No se pudo confirmar tu identidad";

export type SecondFactorProof = { code?: string; passkey?: { challengeId: string; response: AuthenticationResponseJSON }; origin?: string };

/** ¿Tiene la cuenta segundo factor (TOTP o llaves de acceso)? */
export async function hasSecondFactor(userId: string): Promise<boolean> {
  const [u, keys] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { totpEnabledAt: true } }),
    prisma.passkey.count({ where: { userId } }),
  ]);
  return u?.totpEnabledAt != null || keys > 0;
}

/**
 * Cambia el email. Sin 2FA basta la contraseña. Con 2FA exige además un código TOTP (o de recuperación)
 * o una llave de acceso; cualquier fallo da el mismo 403 (`REAUTH_FAILED`), sin decir qué parte falló.
 */
export async function changeEmail(userId: string, currentPassword: string, email: string, ctx: AuditContext = {}, proof: SecondFactorProof = {}) {
  if (await hasSecondFactor(userId)) {
    const ok = await verifyCurrentPassword(userId, currentPassword).then(() => true, (e) => (e instanceof ApiError && e.status === 403 ? false : Promise.reject(e)));
    if (!ok || !(await verifyProof(userId, proof))) throw new ApiError(403, REAUTH_FAILED);
  } else {
    await verifyCurrentPassword(userId, currentPassword);
  }
  const taken = await prisma.user.findFirst({ where: { email, NOT: { id: userId } }, select: { id: true } });
  if (taken) throw new ApiError(409, "Ese email no está disponible");
  const before = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  await prisma.user.update({ where: { id: userId }, data: { email, sessionVersion: { increment: 1 } } });
  await recordEvent(userId, "EMAIL_CHANGED", ctx, `${before.email} → ${email}`);
}

/** "Cerrar sesión en todos los dispositivos": los JWT emitidos dejan de valer. */
export async function revokeAllSessions(userId: string, ctx: AuditContext = {}) {
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  await recordEvent(userId, "SESSIONS_REVOKED", ctx);
}

export async function setAiConsent(userId: string, enabled: boolean, ctx: AuditContext = {}) {
  const { aiConsentAt } = await prisma.user.update({
    where: { id: userId },
    data: { aiConsentAt: enabled ? new Date() : null },
    select: { aiConsentAt: true },
  });
  await recordEvent(userId, "AI_CONSENT_CHANGED", ctx, enabled ? "activado" : "desactivado");
  await recordConsent(userId, "AI", enabled, ctx);
  return { enabled: aiConsentAt != null, aiConsentAt };
}

/**
 * Exportación de mis datos (derechos de acceso y portabilidad, arts. 15 y 20), por módulos (v3.2 N).
 * Sin hash de contraseña ni rutas internas del servidor; los fragmentos vectorizados se
 * omiten porque son derivados de los apuntes (que se pueden volver a subir).
 * Lo cifrado solo sale con `opts.sensitive`. Nada de otras personas: de los comentarios ajenos, vínculos
 * y contactos de seguridad solo queda fecha, papel y estado (sin texto, nombre ni correo).
 */
export async function exportAccount(userId: string, opts: Partial<ExportSelection> = {}) {
  const selection: ExportSelection = { modules: opts.modules ?? [...EXPORT_MODULE_KEYS], sensitive: opts.sensitive === true };
  // v3.2 N · Lo cifrado (ciclo, salud de la mujer, ISAK, bienestar, «entreno sola») solo se descifra si la usuaria lo pide
  const withSecrets = selection.sensitive && dataKeyConfigured();
  const where = { userId };
  const [
    user,
    thresholds,
    trainingSessions,
    personalRecords,
    dailyLoads,
    recoveryMetrics,
    customExercises,
    trainingCycles,
    calendarEvents,
    tasks,
    financialAccounts,
    financialCategories,
    transactions,
    budgets,
    subscriptions,
    macros,
    nutritionGoals,
    studyDocuments,
    chatThreads,
    flashcardDecks,
    flashcardReviews,
    coachReports,
    coachLinks,
    clubMemberships,
    clubNotices,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, timezone: true, aiConsentAt: true, createdAt: true, athleteProfile: true },
    }),
    prisma.thresholdHistory.findMany({ where, orderBy: { effectiveFrom: "asc" } }),
    prisma.trainingSession.findMany({
      where,
      orderBy: { date: "asc" },
      include: {
        track: { include: { intervals: true } },
        technical: { include: { attempts: true } },
        strength: { include: { sets: { include: { exercise: { select: { name: true } } } } } },
      },
    }),
    prisma.personalRecord.findMany({ where }),
    prisma.dailyLoad.findMany({ where, orderBy: { date: "asc" } }),
    prisma.recoveryMetrics.findMany({ where, orderBy: { date: "asc" } }),
    prisma.exercise.findMany({ where }),
    prisma.trainingCycle.findMany({ where }),
    prisma.calendarEvent.findMany({ where }),
    prisma.task.findMany({ where }),
    prisma.financialAccount.findMany({ where }),
    prisma.financialCategory.findMany({ where }),
    prisma.financialTransaction.findMany({ where, orderBy: { date: "asc" }, include: { postings: true } }),
    prisma.budget.findMany({ where }),
    prisma.subscription.findMany({ where }),
    prisma.macros.findMany({ where, orderBy: { date: "asc" } }),
    prisma.nutritionGoal.findMany({ where }),
    prisma.studyDocument.findMany({ where, omit: { storagePath: true } }),
    prisma.chatThread.findMany({ where, include: { messages: { orderBy: { createdAt: "asc" } } } }),
    prisma.flashcardDeck.findMany({ where, include: { cards: true, notes: true } }),
    // v2.0 · Mi propio progreso (también el de mazos compartidos conmigo); nunca el de otras personas.
    prisma.flashcardReview.findMany({ where }),
    prisma.coachReport.findMany({ where }),
    prisma.coachAthlete.findMany({ where: { OR: [{ coachId: userId }, { athleteId: userId }] } }),
    // v2.0 · Mis membresías de club y mis propias cuotas (nunca las de otras personas del club).
    prisma.orgMember.findMany({ where, include: { org: { select: { name: true } }, fees: true, eventResponses: { select: { answer: true, updatedAt: true, event: { select: { title: true, startsAt: true } } } }, attendances: { select: { present: true, updatedAt: true, event: { select: { title: true, startsAt: true } } } }, rides: { select: { seats: true, point: true, leg: true, departTime: true, event: { select: { title: true, startsAt: true } } } }, rideSeats: { select: { createdAt: true, ride: { select: { point: true, leg: true, event: { select: { title: true, startsAt: true } } } } } } } }),
    // v3.26 · los avisos del tablón que escribí yo
    prisma.orgNotice.findMany({ where: { createdById: userId }, select: { orgId: true, body: true, createdAt: true } }),
  ]);
  const [securityEvents, injuries, sessionTemplates, mealTemplates, planMesos, cycle, oneRepMaxes, exerciseAliases, sharedReports, calendarFeeds, women, referenceCurves, physioProtocols, physioReceived, externalWorkouts, personalTokens, healthSyncConflicts, appleDeliveries] = await Promise.all([
    prisma.securityEvent.findMany({ where, orderBy: { createdAt: "desc" }, omit: { userId: true } }),
    prisma.injury.findMany({ where, orderBy: { startedOn: "asc" } }),
    prisma.sessionTemplate.findMany({ where }),
    prisma.mealTemplate.findMany({ where, include: { items: true } }),
    prisma.planMeso.findMany({ where, orderBy: { startDate: "asc" }, include: { days: { orderBy: { key: "asc" } }, feedback: true } }),
    // Datos del ciclo descifrados para su dueña (si el servidor tiene la clave).
    withSecrets ? getCycle(userId, 36500) : Promise.resolve(null),
    prisma.oneRepMax.findMany({ where, orderBy: [{ nameKey: "asc" }, { effectiveFrom: "asc" }] }),
    prisma.exerciseAlias.findMany({ where }),
    // Enlaces compartidos: solo metadatos (el hash del token no sirve a nadie).
    prisma.sharedReport.findMany({ where, omit: { tokenHash: true } }),
    prisma.calendarFeed.findMany({ where, omit: { tokenHash: true } }),
    // Salud de la mujer descifrada para su dueña (si el servidor tiene la clave).
    withSecrets ? getWomen(userId) : Promise.resolve(null),
    // v2.1 · Curvas propias, protocolos propios (sin el seguimiento de las atletas: es de ellas) y lo que me compartieron con mi seguimiento.
    prisma.referenceCurve.findMany({ where: { createdById: userId } }),
    prisma.physioProtocol.findMany({ where: { ownerId: userId }, include: { shares: { select: { athleteId: true, createdAt: true } } } }),
    prisma.physioProtocolShare.findMany({ where: { athleteId: userId }, include: { protocol: { select: { title: true, phases: true } } } }),
    // v3.1 · Bandeja de entrenos del reloj y el estado de mi token de envío (nunca su hash)
    prisma.externalWorkout.findMany({ where, orderBy: { startedAt: "asc" }, omit: { userId: true } }),
    prisma.personalToken.findMany({ where, omit: { tokenHash: true } }),
    prisma.healthSyncConflict.findMany({ where, orderBy: { date: "asc" }, omit: { userId: true } }),
    prisma.appleDelivery.findMany({ where, omit: { userId: true } }),
  ]);
  // v1.5: tests físicos, vuelta por fases, agua, horario, estudio, hábitos, material y comentarios
  const [testResults, fvSeries, returnProtocols, hydration, classSlots, studySessions, habits, equipment, sessionComments, selfTestAttempts, microSessions] = await Promise.all([
    prisma.testResult.findMany({ where, orderBy: { date: "asc" } }),
    prisma.fvSeries.findMany({ where, orderBy: { date: "asc" } }),
    prisma.returnProtocol.findMany({ where }),
    prisma.hydrationLog.findMany({ where, orderBy: { date: "asc" } }),
    prisma.classSlot.findMany({ where }),
    prisma.studySession.findMany({ where, orderBy: { date: "asc" } }),
    prisma.habit.findMany({ where, include: { logs: { select: { date: true }, orderBy: { date: "asc" } } } }),
    prisma.equipment.findMany({ where }),
    // Los de sus sesiones (de quien sea) y los que escribió en sesiones de sus atletas
    prisma.sessionComment.findMany({ where: { OR: [{ athleteId: userId }, { authorId: userId }] }, orderBy: { createdAt: "asc" } }),
    prisma.studySelfTestAttempt.findMany({ where, orderBy: { takenAt: "asc" }, omit: { userId: true } }),
    prisma.studyMicroSession.findMany({ where, orderBy: { completedAt: "asc" }, omit: { userId: true } }),
  ]);
  // v1.6: jabalina, prehab, antropometría, salud (suplementos, citas, enlaces, «entreno sola»), cocina, estudio, viajes y plazos
  const [minimums, weekTemplates, prehabRoutines, bodyMeasures, supplements, appointments, healthReports, safetyContacts, safetyTrips, recipes, shopping, pantry, studyPlanBlocks, grades, trips, deadlines, runUps] = await Promise.all([
    prisma.minimum.findMany({ where }),
    prisma.weekTemplate.findMany({ where }),
    prisma.prehabRoutine.findMany({ where, include: { logs: { select: { date: true }, orderBy: { date: "asc" } } } }),
    // v3.8 AT7a · perímetros y pliegues: cifrados, solo con `sensitive=1`
    withSecrets ? exportMeasures(userId) : Promise.resolve(null),
    prisma.supplement.findMany({ where }),
    prisma.appointment.findMany({ where, orderBy: { at: "asc" } }),
    prisma.healthReport.findMany({ where, omit: { tokenHash: true } }),
    prisma.safetyContact.findMany({
      where: { OR: [{ userId }, { contactId: userId }] },
      select: { status: true, createdAt: true, userId: true, contact: { select: { name: true, email: true } } },
    }),
    prisma.safetyTrip.findMany({ where, orderBy: { startedAt: "asc" } }),
    prisma.recipe.findMany({ where }),
    prisma.shoppingItem.findMany({ where }),
    prisma.pantryItem.findMany({ where }),
    prisma.studyPlanBlock.findMany({ where, orderBy: { date: "asc" } }),
    prisma.grade.findMany({ where }),
    prisma.trip.findMany({ where }),
    prisma.deadline.findMany({ where, orderBy: { dueOn: "asc" } }),
    // v3.27 · talonamientos propios con sus apuntes
    prisma.runUp.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true }, include: { checks: { orderBy: { date: "asc" }, omit: { runUpId: true } } } }),
  ]);
  // v1.7: llaves de acceso (solo nombre y fechas), consentimientos, derechos, rutinas, bienestar (descifrado),
  // fotos y justificantes (solo metadatos: los ficheros cifrados no van en el JSON), plan de comidas,
  // tomas de suplementos, sudoración, trabajos, presupuesto de temporada y cambios de precio
  // NC10 · series de Apple Salud (solo las propias; sin cifrar: es el módulo de recuperación)
  const [healthDaily, glucoseSamples] = await Promise.all([
    prisma.healthDaily.findMany({ where, orderBy: { date: "asc" }, omit: { userId: true } }),
    prisma.glucoseSample.findMany({ where, orderBy: { at: "asc" }, omit: { userId: true } }),
  ]);
  // v3.24 · cada repaso hecho y las imágenes de tarjetas (solo metadatos: las imágenes salen en «Exportar a Anki»)
  const [flashcardReviewLogs, flashcardImages] = await Promise.all([
    prisma.flashcardReviewLog.findMany({ where, orderBy: { reviewedAt: "asc" }, omit: { userId: true } }),
    prisma.flashcardImage.findMany({ where, select: { id: true, mime: true, bytes: true, width: true, height: true, createdAt: true } }),
  ]);
  const [recurring, fasts, fastSchedule, weightGoal, mealMenus, passkeys, consents, privacyRequests, routines, wellbeing, bodyComposition, biomarkers, allergies, morningChecks, sessionPain, progressPhotos, injuryPhotos, mealPlan, supplementLogs, sweatTests, assignments, seasonBudgets, receipts, priceChanges] = await Promise.all([
    prisma.recurringItem.findMany({ where, orderBy: { createdAt: "asc" }, include: { occurrences: { select: { date: true, outcome: true }, orderBy: { date: "asc" } } } }),
    prisma.fast.findMany({ where, orderBy: { startAt: "asc" }, omit: { userId: true } }),
    prisma.fastSchedule.findUnique({ where, omit: { userId: true } }),
    prisma.weightGoal.findUnique({ where, omit: { userId: true } }),
    // v3.6 NC13 · menús recibidos (sin la profesional ni su borrador); los que escribió la usuaria como profesional no salen aquí
    prisma.mealMenu.findMany({ where: { clientId: userId, status: { not: "DRAFT" } }, orderBy: { createdAt: "asc" }, select: { name: true, note: true, days: true, status: true, acceptedDays: true, payload: true, sentAt: true, decidedAt: true } }),
    prisma.passkey.findMany({ where, select: { name: true, createdAt: true, lastUsedAt: true, backedUp: true } }),
    prisma.consent.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true } }),
    prisma.privacyRequest.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true } }),
    prisma.routineProfile.findMany({ where, include: { tests: { orderBy: { date: "asc" } } } }),
    withSecrets ? listWellbeing(userId, localDay(new Date()), 36500) : Promise.resolve(null),
    withSecrets ? listBodyComposition(userId) : Promise.resolve(null),
    withSecrets ? exportBiomarkers(userId) : Promise.resolve(null),
    withSecrets ? exportAllergies(userId) : Promise.resolve(null),
    // v3.8 AT5 · control de la mañana (zonas, síntomas, VFC por series, nota): cifrado, solo con `sensitive=1`
    withSecrets ? exportMorning(userId) : Promise.resolve(null),
    // v3.8 AT6 · dolor por sesión (durante, a la hora, al día siguiente): cifrado, solo con `sensitive=1`
    withSecrets ? exportSessionPain(userId) : Promise.resolve(null),
    // v3.8 AT7a · fotos de progreso: solo el domingo y el tipo (la imagen no va en el JSON), solo con `sensitive=1`
    withSecrets ? exportProgressPhotos(userId) : Promise.resolve(null),
    prisma.injuryPhoto.findMany({ where, select: { id: true, injuryId: true, mime: true, takenOn: true, createdAt: true } }),
    prisma.mealPlanEntry.findMany({ where, orderBy: { date: "asc" }, include: { recipe: { select: { name: true } } } }),
    prisma.supplementLog.findMany({ where, orderBy: { date: "asc" }, select: { supplementId: true, date: true, supplement: { select: { name: true } } } }),
    prisma.sweatTest.findMany({ where, orderBy: { date: "asc" } }),
    prisma.assignment.findMany({ where, orderBy: { dueOn: "asc" } }),
    prisma.seasonBudget.findMany({ where }),
    prisma.receipt.findMany({ where, select: { id: true, transactionId: true, mime: true, createdAt: true } }),
    prisma.subscriptionPriceChange.findMany({ where: { subscription: { userId } }, orderBy: { on: "asc" } }),
  ]);
  // v3.23: metas de ahorro, gastos compartidos (los nombres los escribió la dueña) y propuestas ya resueltas
  const [savings, splitGroups, subscriptionDismissals] = await Promise.all([
    prisma.savingsGoal.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true }, include: { entries: { orderBy: { date: "asc" }, omit: { goalId: true } } } }),
    prisma.splitGroup.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true }, include: { members: { orderBy: { order: "asc" }, omit: { groupId: true } }, expenses: { orderBy: { date: "asc" }, omit: { groupId: true }, include: { shares: { select: { memberId: true, amountCents: true } } } } } }),
    prisma.subscriptionDismissal.findMany({ where, select: { key: true, createdAt: true } }),
  ]);
  // v1.9: proveedor de IA elegido, sin la clave (ni cifrada): al restaurar hay que volver a ponerla
  // v1.10: Telegram vinculado (el chat es tuyo; los códigos de vinculación no se exportan)
  const ownFoods = await prisma.foodProduct.findMany({ where: { ownerId: userId }, omit: { raw: true, ownerId: true } });
  // v1.10: conexión con Strava, sin los tokens
  const strava = await prisma.stravaLink.findUnique({ where: { userId }, select: { athleteId: true, scope: true, createdAt: true, lastSyncAt: true } });
  const telegram = await prisma.telegramLink.findUnique({ where: { userId }, select: { chatId: true, enabled: true, linkedAt: true } });
  const aiProvider = await prisma.aiCredential.findUnique({ where: { userId }, select: { provider: true, baseUrl: true, model: true, embeddingModel: true, verifiedAt: true } });
  // v1.8: revisiones, objetivos, reglas de categoría, bandeja de avisos, uso local y papelera
  const [weeklyReviews, goals, categoryRules, inbox, pageUsage, trash] = await Promise.all([
    prisma.weeklyReview.findMany({ where, orderBy: { weekStart: "asc" }, omit: { userId: true } }),
    prisma.goal.findMany({ where, orderBy: { createdAt: "asc" }, omit: { userId: true } }),
    prisma.categoryRule.findMany({ where, select: { pattern: true, createdAt: true, category: { select: { name: true } } } }),
    prisma.notificationLog.findMany({ where: { userId, title: { not: null } }, orderBy: { sentAt: "asc" }, select: { title: true, body: true, url: true, sentAt: true, readAt: true } }),
    prisma.pageUsage.findMany({ where, orderBy: [{ week: "asc" }, { path: "asc" }], select: { path: true, week: true, count: true } }),
    prisma.trashItem.findMany({ where, orderBy: { deletedAt: "asc" }, select: { kind: true, label: true, data: true, deletedAt: true } }),
  ]);
  // Lo cifrado (nota y ubicación de «entreno sola») va descifrado solo si la usuaria lo pidió; si no, ni la clave `details`
  const safetyTripsOut = safetyTrips.map(({ data, ...t }) => (withSecrets ? { ...t, details: data ? openJson(data) : null } : t));
  // Contactos: la persona que yo elegí es mío; si yo soy el contacto de otra, solo queda que lo soy (nada de su identidad)
  const safetyContactsOut = safetyContacts.map((c) => ({ status: c.status, createdAt: c.createdAt, role: c.userId === userId ? "MY_CONTACT" : "I_AM_CONTACT", ...(c.userId === userId ? { person: c.contact } : {}) }));
  // Comentarios: el texto que escribí yo; de los ajenos solo que existen (fecha y sesión), sin texto ni autor
  const commentsOut = sessionComments.map((c) => ({ id: c.id, sessionId: c.sessionId, createdAt: c.createdAt, writtenByMe: c.authorId === userId, aboutMe: c.athleteId === userId, ...(c.authorId === userId ? { body: c.body } : {}) }));
  // Vínculos con entrenadoras o atletas: mi papel, estado, permisos y fechas; sin nombre ni correo de la otra persona
  const linksOut = coachLinks.map((l) => ({ id: l.id, status: l.status, canPlan: l.canPlan, scopes: l.scopes, createdAt: l.createdAt, acceptedAt: l.acceptedAt, myRole: l.coachId === userId ? "COACH" : "ATHLETE" }));
  // v3.7 AT1a · reglas de aviso propias (umbrales y mensajes que escribió la usuaria)
  const alertRules = await prisma.athleteRule.findMany({ where, orderBy: { createdAt: "asc" }, select: { key: true, kind: true, enabled: true, params: true, message: true, createdAt: true, updatedAt: true } });
  // v3.13 E10 · cuotas que apuntó la entrenadora cuando esto era una ficha sin cuenta (siguen siendo un dato sobre la atleta)
  const claimedFees = await prisma.managedFee.findMany({ where: { userId, claimedAlias: { not: null } }, orderBy: { dueDate: "asc" }, select: { claimedAlias: true, concept: true, amountCents: true, currency: true, dueDate: true, status: true, paidAt: true } });
  const full = {
    exportedAt: new Date().toISOString(),
    format: "lifeos-export/2",
    user,
    training: {
      thresholds,
      sessions: trainingSessions,
      personalRecords,
      dailyLoads,
      customExercises,
      cycles: trainingCycles,
      templates: sessionTemplates,
      oneRepMaxes,
      exerciseAliases,
      physicalTests: testResults,
      fvSeries,
      equipment,
      comments: commentsOut,
      minimums,
      weekTemplates,
      prehabRoutines,
      routines,
      alertRules,
      runUps,
      // v3.16 V1 · solo los datos de cada clip; el vídeo se descarga aparte
      throwVideos: await exportThrowVideos(userId),
      // v3.28 · los que he escrito yo en vídeos que me han compartido
      videoCommentsWritten: await exportWrittenVideoComments(userId),
    },
    recovery: { metrics: recoveryMetrics, injuries, returnProtocols, menstrualCycle: cycle, womenHealth: women ? { settings: women.settings, logs: women.logs } : null,
      bodyMeasures,
      supplements,
      appointments,
      healthReports,
      safety: { contacts: safetyContactsOut, trips: safetyTripsOut },
      wellbeing,
      healthDaily,
      glucoseSamples,
      biomarkers,
      allergies,
      morningChecks,
      sessionPain,
      progressPhotos,
      bodyComposition: bodyComposition?.map((r) => ({ date: r.date, source: r.source, input: r.input })) ?? null,
      injuryPhotos,
      supplementLogs: supplementLogs.map((l) => ({ supplementId: l.supplementId, supplement: l.supplement.name, date: l.date })),
    },
    planning: { calendarEvents, tasks, importedPlan: planMesos },
    finance: {
      accounts: financialAccounts,
      categories: financialCategories,
      transactions,
      budgets,
      subscriptions,
      trips,
      deadlines,
      seasonBudgets,
      savingsGoals: savings,
      splitGroups,
      subscriptionDismissals,
      receipts,
      priceChanges,
      categoryRules: categoryRules.map((r) => ({ pattern: r.pattern, category: r.category.name, createdAt: r.createdAt })),
    },
    nutrition: { ownFoods, entries: macros, goals: nutritionGoals, favorites: mealTemplates, hydration, recipes, shopping, pantry, mealPlan: mealPlan.map(({ recipe, ...m }) => ({ ...m, recipeName: recipe?.name ?? null })), mealMenus, sweatTests, recurring, fasts, fastSchedule, weightGoal },
    study: { documents: studyDocuments, chatThreads, flashcardDecks, flashcardReviews, flashcardReviewLogs, flashcardImages, classSlots, sessions: studySessions, habits, planBlocks: studyPlanBlocks, grades, assignments, selfTestAttempts, microSessions },
    coach: { reports: coachReports, links: linksOut, sharedReports, ...(claimedFees.length ? { feesFromClaimedRecord: claimedFees } : {}) },
    clubs: { memberships: clubMemberships, noticesWritten: clubNotices },
    training21: { referenceCurves, physioProtocols, physioReceived },
    calendarFeeds,
    appleFitness: { workouts: externalWorkouts, tokens: personalTokens },
    appleHealth: { conflicts: healthSyncConflicts, deliveries: appleDeliveries },
    security: { events: securityEvents, passkeys },
    privacy: { consents, requests: privacyRequests, aiProvider, telegram, strava },
    goals: { goals, weeklyReviews },
    app: { notifications: inbox, pageUsage, trash },
  };
  return shapeExport(full, selection);
}

/**
 * Borrado definitivo (derecho de supresión). El orden importa: varias FK son
 * RESTRICT (Posting→cuenta, Subscription→cuenta, StrengthSet→ejercicio) y la
 * cascada desde User no garantiza el orden entre tablas hermanas.
 */
export async function deleteAccount(userId: string, password: string) {
  await verifyCurrentPassword(userId, password);
  // v3.11 E11 · Una entrenadora con fichas sin cuenta no se borra: se perderían los datos de otras personas sin decidirlo una a una
  const fichas = await prisma.managedAthlete.count({ where: { coachId: userId } });
  if (fichas) throw new ApiError(409, `Llevas ${fichas === 1 ? "1 ficha" : `${fichas} fichas`} de atletas sin cuenta (archivadas incluidas). Expórtalas si las necesitas y bórralas en «Mis atletas» antes de eliminar tu cuenta.`, { code: "managed_athletes", count: fichas });
  await purgeUser(userId);
}

/** Borra la cuenta y sus ficheros sin pedir contraseña (cuentas demo caducadas o borradas por administración). */
export async function purgeUser(userId: string) {
  await prisma.$transaction((tx) => purgeUserRows(tx, userId));
  await purgeUserFiles(userId);
}

/** Ficheros de una cuenta ya borrada: siempre DESPUÉS de confirmar la transacción. */
export const purgeUserFiles = (userId: string) => rm(path.resolve(env().UPLOAD_DIR, userId), { recursive: true, force: true });

/** Solo las filas, dentro de la transacción de quien llama (borrar una ficha, o reclamarla sin su histórico). */
export async function purgeUserRows(tx: Prisma.TransactionClient, userId: string) {
  // Ejercicios propios usados en sesiones de otros atletas (planificadas por
  // este coach): pasan al catálogo global para no romper datos ajenos.
  await tx.exercise.updateMany({
    where: { userId, sets: { some: { strengthSession: { session: { userId: { not: userId } } } } } },
    data: { userId: null },
  });
  await tx.financialTransaction.deleteMany({ where: { userId } }); // postings en cascada
  await tx.subscription.deleteMany({ where: { userId } });
  await tx.trainingSession.deleteMany({ where: { userId } }); // series de fuerza en cascada
  await tx.user.delete({ where: { id: userId } });
}
