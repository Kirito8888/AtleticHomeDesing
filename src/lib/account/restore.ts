import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { dateOnly } from "@/lib/dates";
import { cycleLogSchema, cycleSettingsSchema } from "@/lib/health/cycle";
import { logCycleDay, saveCycleSettings } from "@/lib/health/cycle-service";
import { saveBodyComposition } from "@/lib/health/isak-service";
import { addHealthLog, saveWomenSettings } from "@/lib/health/women-service";
import { prisma } from "@/lib/prisma";
import { upsertRule } from "@/lib/rules/athlete-rules-service";
import { prefsSchema } from "@/lib/rules/prefs";
import { EVENTS } from "@/lib/training/disciplines";
import { profileSchema } from "@/lib/training/profile-schema";
import { restoreAllergies } from "@/lib/nutrition/allergy-service";
import { restoreMeasures } from "@/lib/recovery/body-measures-service";
import { createBiomarker, setBiomarkerEntry, updateBiomarker } from "@/lib/health/biomarker-service";
import { addWellbeing, parseWellbeing } from "@/lib/recovery/wellbeing-service";
import { dataKeyConfigured } from "@/lib/security/data-key";
import { sessionInputFromSnapshot } from "@/lib/account/session-snapshot";
import { createTrainingSession, recomputeDailyLoads } from "@/lib/training/service";

/**
 * Restaurar una exportación (lifeos-export/2) en una cuenta VACÍA (v1.6).
 * Entra: perfil de atleta (v2.2: prueba, disciplinas, constantes de carga y «Mis reglas»), entrenos (sesiones con sus series, intentos e intervalos), umbrales, RM, tests, material,
 * mínimas, semanas tipo y prehabilitación; recuperación, molestias, antropometría, suplementos y citas;
 * ciclo y salud de la mujer (se vuelven a cifrar con la clave de este servidor); calendario y tareas;
 * comidas, agua, objetivos, recetas y lista de la compra; horario, estudio, plan de estudio, notas y
 * hábitos; plazos. v1.7: etiquetas de las sesiones, tomas de suplementos, plan de comidas, sudoración,
 * trabajos, presupuesto de temporada y diario de bienestar (se vuelve a cifrar). v3.23: metas de ahorro y gastos compartidos.
 * No entra: finanzas (asientos con cuentas) ni viajes, apuntes, chats y flashcards con su progreso (los ficheros no van
 * en la exportación; v2.0: tampoco clubes ni cuotas, que son vínculos como los del coach), planes importados o con IA, vínculos con el coach o de «entreno sola» ni enlaces
 * compartidos; tampoco rutinas del cuestionario (van con su plan), llaves de acceso (son de este
 * dispositivo y servidor), consentimientos (se vuelven a dar) ni fotos o justificantes (sus ficheros).
 */
type Row = Record<string, unknown>;
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const get = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Row)[k] : undefined), o);
/** Copia solo las columnas que existen en la tabla, sin id ni userId (de otra instalación). */
function pick(row: Row, fields: Record<string, string>, drop: string[] = []): Row {
  const out: Row = {};
  for (const k of Object.keys(fields)) if (!["id", "userId", "createdAt", "updatedAt", ...drop].includes(k) && row[k] != null) out[k] = row[k]; // los null se quedan en su valor por defecto (y los Json no admiten null)
  return out;
}
const day = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : null);

export async function isEmptyAccount(userId: string) {
  const [s, r, m, t] = await Promise.all([
    prisma.trainingSession.count({ where: { userId } }),
    prisma.recoveryMetrics.count({ where: { userId } }),
    prisma.macros.count({ where: { userId } }),
    prisma.financialTransaction.count({ where: { userId } }),
  ]);
  return s + r + m + t === 0;
}

export async function restoreExport(userId: string, data: unknown) {
  if (get(data, "format") !== "lifeos-export/2") throw new ApiError(400, "No es una exportación de Atlenza ni de LifeOS (formato lifeos-export/2)");
  if (!(await isEmptyAccount(userId))) throw new ApiError(409, "Solo se restaura en una cuenta vacía (sin sesiones, recuperación, comidas ni movimientos)");
  const counts: Record<string, number> = {};
  const skipped: string[] = [];
  const add = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);

  // Ejercicios propios: se recrean y se mapean por nombre; los del catálogo, por nombre también
  const exMap = new Map<string, string>();
  const catalog = await prisma.exercise.findMany({ where: { userId: null }, select: { id: true, name: true } });
  const byName = new Map(catalog.map((e) => [e.name.toLowerCase(), e.id]));
  for (const e of arr(get(data, "training", "customExercises"))) {
    const created = await prisma.exercise.create({ data: { ...pick(e, Prisma.ExerciseScalarFieldEnum, ["videoPath", "videoMime", "videoBytes"]), userId } as Prisma.ExerciseUncheckedCreateInput, select: { id: true } }).catch(() => null);
    if (created) {
      exMap.set(String(e.id), created.id);
      add("ejercicios propios");
    }
  }

  // Perfil de atleta (v2.2): prueba, disciplinas, constantes de carga y «Mis reglas». Antes que las sesiones: sus constantes mandan en el PMC
  const rawProfile = get(data, "user", "athleteProfile");
  if (rawProfile && typeof rawProfile === "object") {
    const p = rawProfile as Row;
    const parsed = profileSchema.safeParse({ ...p, birthDate: day(p.birthDate) });
    const prefs = p.prefs == null ? ({ success: true, data: undefined } as const) : prefsSchema.safeParse(p.prefs);
    if (parsed.success && prefs.success) {
      const { birthDate, ...rest } = parsed.data;
      const profile = {
        ...rest,
        birthDate: birthDate ? dateOnly(birthDate) : null,
        ...(rest.primaryEvent ? { primaryDiscipline: EVENTS[rest.primaryEvent].discipline } : {}),
        ...(prefs.data ? { prefs: prefs.data as Prisma.InputJsonValue } : {}),
      };
      await prisma.athleteProfile.upsert({ where: { userId }, create: { userId, ...profile }, update: profile });
      add("perfil");
    } else skipped.push("perfil de atleta");
  }

  // v3.7 AT1a · reglas de aviso: se validan otra vez con el catálogo; las inválidas se saltan
  for (const r of arr(get(data, "training", "alertRules"))) {
    try {
      await upsertRule(userId, pick(r, { key: "key", kind: "kind", enabled: "enabled", params: "params", message: "message" }));
      add("reglas de aviso");
    } catch {
      skipped.push("regla de aviso no válida");
    }
  }

  // Umbrales (antes de las sesiones: el TSS de cada fecha los usa)
  for (const t of arr(get(data, "training", "thresholds"))) {
    await prisma.thresholdHistory.create({ data: { ...pick(t, Prisma.ThresholdHistoryScalarFieldEnum), userId } as Prisma.ThresholdHistoryUncheckedCreateInput });
    add("umbrales");
  }

  // Sesiones: se vuelven a validar y a crear (recalcula TSS y marcas)
  for (const s of arr(get(data, "training", "sessions"))) {
    const { date, parsed } = sessionInputFromSnapshot(s, (x) => exMap.get(String(x.exerciseId)) ?? byName.get(String(get(x, "exercise", "name") ?? "").toLowerCase()) ?? (catalog.some((c) => c.id === x.exerciseId) ? String(x.exerciseId) : null));
    if (!parsed.success) {
      skipped.push(`sesión del ${date}`);
      continue;
    }
    // La carga se recalcula una sola vez al final (O4), no por cada sesión.
    await createTrainingSession(userId, null, parsed.data, { skipLoads: true });
    add("sesiones");
  }

  // Tablas simples: copia directa de columnas
  const simple: Array<[string, unknown, Record<string, string>, (d: Row) => Promise<unknown>, string[]?]> = [
    ["RM", get(data, "training", "oneRepMaxes"), Prisma.OneRepMaxScalarFieldEnum, (d) => prisma.oneRepMax.create({ data: d as never })],
    ["tests físicos", get(data, "training", "physicalTests"), Prisma.TestResultScalarFieldEnum, (d) => prisma.testResult.create({ data: d as never })],
    ["perfil F-V", get(data, "training", "fvSeries"), Prisma.FvSeriesScalarFieldEnum, (d) => prisma.fvSeries.create({ data: d as never })],
    ["material", get(data, "training", "equipment"), Prisma.EquipmentScalarFieldEnum, (d) => prisma.equipment.create({ data: { ...d, transactionId: null } as never })],
    ["días de recuperación", get(data, "recovery", "metrics"), Prisma.RecoveryMetricsScalarFieldEnum, (d) => prisma.recoveryMetrics.create({ data: d as never })],
    ["molestias", get(data, "recovery", "injuries"), Prisma.InjuryScalarFieldEnum, (d) => prisma.injury.create({ data: d as never })],
    ["eventos", get(data, "planning", "calendarEvents"), Prisma.CalendarEventScalarFieldEnum, (d) => prisma.calendarEvent.create({ data: { ...d, cycleId: null } as never })],
    ["tareas", get(data, "planning", "tasks"), Prisma.TaskScalarFieldEnum, (d) => prisma.task.create({ data: { ...d, repeatNextId: null } as never })],
    ["comidas", get(data, "nutrition", "entries"), Prisma.MacrosScalarFieldEnum, (d) => prisma.macros.create({ data: { ...d, nutrients: d.nutrients ?? Prisma.DbNull, clientKey: null, foodProductId: null, customName: (d.customName as string | null) ?? "Alimento (restaurado)" } as never })],
    ["objetivos de nutrición", get(data, "nutrition", "goals"), Prisma.NutritionGoalScalarFieldEnum, (d) => prisma.nutritionGoal.create({ data: d as never })],
    ["agua", get(data, "nutrition", "hydration"), Prisma.HydrationLogScalarFieldEnum, (d) => prisma.hydrationLog.create({ data: { ...d, clientKey: null } as never })],
    ["bloques de estudio", get(data, "study", "sessions"), Prisma.StudySessionScalarFieldEnum, (d) => prisma.studySession.create({ data: { ...d, moduleId: null, clientKey: null } as never })],
    // v1.6
    ["mínimas", get(data, "training", "minimums"), Prisma.MinimumScalarFieldEnum, (d) => prisma.minimum.create({ data: d as never })],
    ["semanas tipo", get(data, "training", "weekTemplates"), Prisma.WeekTemplateScalarFieldEnum, (d) => prisma.weekTemplate.create({ data: d as never })],
    ["citas", get(data, "recovery", "appointments"), Prisma.AppointmentScalarFieldEnum, (d) => prisma.appointment.create({ data: d as never })],
    ["lista de la compra", get(data, "nutrition", "shopping"), Prisma.ShoppingItemScalarFieldEnum, (d) => prisma.shoppingItem.create({ data: d as never })],
    ["despensa", get(data, "nutrition", "pantry"), Prisma.PantryItemScalarFieldEnum, (d) => prisma.pantryItem.create({ data: d as never })],
    ["notas", get(data, "study", "grades"), Prisma.GradeScalarFieldEnum, (d) => prisma.grade.create({ data: d as never })],
    ["plazos", get(data, "finance", "deadlines"), Prisma.DeadlineScalarFieldEnum, (d) => prisma.deadline.create({ data: d as never })],
    // v1.7
    ["pruebas de sudoración", get(data, "nutrition", "sweatTests"), Prisma.SweatTestScalarFieldEnum, (d) => prisma.sweatTest.create({ data: d as never })],
    ["trabajos y entregas", get(data, "study", "assignments"), Prisma.AssignmentScalarFieldEnum, (d) => prisma.assignment.create({ data: d as never })],
    // v2.9 (los intentos de autoevaluación dependen de las asignaturas, que no se restauran: solo van en la exportación)
    ["sesiones de micro-pasos", get(data, "study", "microSessions"), Prisma.StudyMicroSessionScalarFieldEnum, (d) => prisma.studyMicroSession.create({ data: d as never })],
    ["presupuestos de temporada", get(data, "finance", "seasonBudgets"), Prisma.SeasonBudgetScalarFieldEnum, (d) => prisma.seasonBudget.create({ data: d as never })],
  ];
  // Suplementos y recetas: se guardan los ids nuevos para enlazar tomas y plan de comidas (v1.7)
  const suppMap = new Map<string, string>();
  for (const r of arr(get(data, "recovery", "supplements"))) {
    const created = await prisma.supplement.create({ data: { ...pick(r, Prisma.SupplementScalarFieldEnum), userId } as never, select: { id: true } }).catch(() => null);
    if (created) {
      suppMap.set(String(r.id), created.id);
      add("suplementos");
    } else skipped.push("suplementos");
  }
  const suppLogs = arr(get(data, "recovery", "supplementLogs")).flatMap((l) => {
    const supplementId = suppMap.get(String(l.supplementId));
    return supplementId && day(l.date) ? [{ userId, supplementId, date: dateOnly(day(l.date)!) }] : [];
  });
  if (suppLogs.length) add("tomas de suplementos", (await prisma.supplementLog.createMany({ data: suppLogs, skipDuplicates: true })).count);
  const recipeMap = new Map<string, string>();
  for (const r of arr(get(data, "nutrition", "recipes"))) {
    const created = await prisma.recipe.create({ data: { ...pick(r, Prisma.RecipeScalarFieldEnum), userId } as never, select: { id: true } }).catch(() => null);
    if (created) {
      recipeMap.set(String(r.id), created.id);
      add("recetas");
    } else skipped.push("recetas");
  }
  for (const m of arr(get(data, "nutrition", "mealPlan"))) {
    const recipeId = recipeMap.get(String(m.recipeId));
    if (!recipeId || !day(m.date)) {
      skipped.push("plan de comidas");
      continue;
    }
    await prisma.mealPlanEntry.create({ data: { userId, recipeId, date: dateOnly(day(m.date)!), mealType: m.mealType as never, servings: Number(m.servings) || 1 } }).then(
      () => add("plan de comidas"),
      () => skipped.push("plan de comidas"),
    );
  }
  // v3.5 NC7 · ayunos y horario (los recurrentes no se restauran: apuntan a alimentos y favoritas con ids de otra cuenta)
  for (const f of arr(get(data, "nutrition", "fasts"))) {
    const startAt = new Date(String(f.startAt));
    const endAt = f.endAt ? new Date(String(f.endAt)) : null;
    if (Number.isNaN(startAt.getTime()) || !endAt || Number.isNaN(endAt.getTime())) {
      skipped.push("ayunos");
      continue;
    }
    await prisma.fast.create({ data: { userId, startAt, endAt, targetMinutes: Number(f.targetMinutes) || 960, note: typeof f.note === "string" ? f.note : null } }).then(
      () => add("ayunos"),
      () => skipped.push("ayunos"),
    );
  }
  // Clases y exámenes: se guardan los ids nuevos para enlazar los bloques del plan de estudio
  // (las asignaturas y temas no se restauran: los bloques de su ruta vuelven sin moduleId/topicId)
  const slotMap = new Map<string, string>();
  for (const r of arr(get(data, "study", "classSlots"))) {
    const created = await prisma.classSlot.create({ data: { ...pick(r, Prisma.ClassSlotScalarFieldEnum), userId } as never, select: { id: true } }).catch(() => null);
    if (created) {
      slotMap.set(String(r.id), created.id);
      add("clases y exámenes");
    } else skipped.push("clases y exámenes");
  }
  for (const r of arr(get(data, "study", "planBlocks"))) {
    await prisma.studyPlanBlock
      .create({ data: { ...pick(r, Prisma.StudyPlanBlockScalarFieldEnum, ["examId", "moduleId", "topicId"]), examId: slotMap.get(String(r.examId)) ?? null, userId } as never })
      .then(() => add("plan de estudio"), () => skipped.push("plan de estudio"));
  }
  // Rutinas de prehabilitación con sus días
  for (const r of arr(get(data, "training", "prehabRoutines"))) {
    const routine = await prisma.prehabRoutine.create({ data: { ...pick(r, Prisma.PrehabRoutineScalarFieldEnum), userId } as never, select: { id: true } }).catch(() => null);
    if (!routine) {
      skipped.push("prehabilitación");
      continue;
    }
    const dates = arr(r.logs).flatMap((l) => (day(l.date) ? [dateOnly(day(l.date)!)] : []));
    if (dates.length) await prisma.prehabLog.createMany({ data: dates.map((date) => ({ userId, routineId: routine.id, date })), skipDuplicates: true });
    add("prehabilitación");
  }
  for (const [label, rows, fields, create] of simple) {
    for (const r of arr(rows)) {
      try {
        await create({ ...pick(r, fields), userId });
        add(label);
      } catch {
        skipped.push(label);
      }
    }
  }
  // v3.23 · metas de ahorro y gastos compartidos: no dependen de las cuentas. Cada uno entra entero o no entra.
  for (const g of arr(get(data, "finance", "savingsGoals"))) {
    const entries = arr(g.entries).map((e) => ({ date: dateOnly(day(e.date) ?? ""), amountCents: Number(e.amountCents) }));
    await prisma.savingsGoal.create({ data: { userId, name: String(g.name), targetCents: Number(g.targetCents), dueOn: dateOnly(day(g.dueOn) ?? ""), entries: { create: entries } } }).then(
      () => add("metas de ahorro"),
      () => skipped.push("metas de ahorro"),
    );
  }
  for (const g of arr(get(data, "finance", "splitGroups"))) {
    await prisma
      .$transaction(async (tx) => {
        const group = await tx.splitGroup.create({ data: { userId, name: String(g.name) }, select: { id: true } });
        const people = new Map<string, string>();
        for (const m of arr(g.members)) people.set(String(m.id), (await tx.splitMember.create({ data: { groupId: group.id, name: String(m.name), isMe: Boolean(m.isMe), order: Number(m.order) || 0 }, select: { id: true } })).id);
        for (const e of arr(g.expenses)) {
          await tx.splitExpense.create({
            data: { groupId: group.id, paidById: people.get(String(e.paidById))!, kind: e.kind === "SETTLEMENT" ? "SETTLEMENT" : "EXPENSE", date: dateOnly(day(e.date) ?? ""), description: String(e.description), amountCents: Number(e.amountCents), shares: { create: arr(e.shares).map((s) => ({ memberId: people.get(String(s.memberId))!, amountCents: Number(s.amountCents) })) } },
          });
        }
      }, { timeout: 60_000 })
      .then(
        () => add("gastos compartidos"),
        () => skipped.push("gastos compartidos"),
      );
  }
  // Hábitos con sus días (se guarda el id nuevo para los objetivos de racha, v1.8)
  const habitMap = new Map<string, string>();
  for (const h of arr(get(data, "study", "habits"))) {
    const habit = await prisma.habit.create({ data: { userId, name: String(h.name), archived: Boolean(h.archived) } });
    habitMap.set(String(h.id), habit.id);
    const dates = arr(h.logs).flatMap((l) => (day(l.date) ? [dateOnly(day(l.date)!)] : []));
    if (dates.length) await prisma.habitLog.createMany({ data: dates.map((date) => ({ userId, habitId: habit.id, date })), skipDuplicates: true });
    add("hábitos");
  }

  // v1.8 · Revisiones semanales y objetivos. Los de gasto apuntan a categorías de finanzas, que no se restauran.
  for (const r of arr(get(data, "goals", "weeklyReviews"))) {
    try {
      await prisma.weeklyReview.create({ data: { ...pick(r, Prisma.WeeklyReviewScalarFieldEnum), userId } as never });
      add("revisiones semanales");
    } catch {
      skipped.push("revisiones semanales");
    }
  }
  for (const g of arr(get(data, "goals", "goals"))) {
    const row = { ...pick(g, Prisma.GoalScalarFieldEnum), userId } as Row;
    if (row.kind === "BUDGET") {
      skipped.push("objetivos de gasto");
      continue;
    }
    if (row.kind === "HABIT") {
      const habitId = habitMap.get(String(row.linkRef));
      if (!habitId) {
        skipped.push("objetivos de racha");
        continue;
      }
      row.linkRef = habitId;
    }
    try {
      await prisma.goal.create({ data: row as never });
      add("objetivos");
    } catch {
      skipped.push("objetivos");
    }
  }

  // Ciclo y salud de la mujer: venían descifrados; se cifran con la clave de este servidor
  if (dataKeyConfigured()) {
    const cyc = get(data, "recovery", "menstrualCycle");
    const cs = cycleSettingsSchema.safeParse(get(cyc, "settings"));
    if (cs.success) await saveCycleSettings(userId, cs.data);
    for (const l of arr(get(cyc, "logs"))) {
      const p = cycleLogSchema.safeParse(l);
      if (p.success) {
        await logCycleDay(userId, p.data);
        add("días del ciclo");
      }
    }
    // v1.7 · diario de bienestar: venía descifrado; se valida y se vuelve a cifrar
    for (const w of arr(get(data, "recovery", "wellbeing"))) {
      try {
        const { id: _wid, ...entry } = w;
        void _wid;
        await addWellbeing(userId, parseWellbeing(entry));
        add("bienestar");
      } catch {
        skipped.push("bienestar");
      }
    }
    for (const b of arr(get(data, "recovery", "bodyComposition"))) {
      await saveBodyComposition(userId, get(b, "input"), get(b, "source") === "import" ? "import" : "manual").then(
        () => add("composición corporal"),
        () => skipped.push("composición corporal"),
      );
    }
    // NC9 · biometría propia: definiciones y registros (se cifran con la clave de este servidor)
    for (const b of arr(get(data, "recovery", "biomarkers"))) {
      try {
        const { id } = await createBiomarker(userId, { name: get(b, "name"), unit: get(b, "unit") ?? "", kind: get(b, "kind") });
        if (get(b, "archived") === true) await updateBiomarker(userId, id, { archived: true });
        for (const e of arr(get(b, "entries"))) await setBiomarkerEntry(userId, id, String(get(e, "date")), get(e, "value")).catch(() => skipped.push("registro de biometría"));
        add("biometría propia");
      } catch {
        skipped.push("marcador de biometría");
      }
    }
    // v3.8 AT7a · perímetros y pliegues: se vuelven a cifrar (nunca en claro); vale también la exportación antigua `{ data: { girths, skinfolds } }`
    const measures = arr(get(data, "recovery", "bodyMeasures"));
    if (measures.length) {
      const n = await restoreMeasures(userId, measures).catch(() => 0);
      if (n) add("antropometría", n);
      if (n < measures.length) skipped.push(`antropometría (${measures.length - n})`);
    }
    // NC14 · alergias e intolerancias (cifradas con la clave de este servidor)
    const al = get(data, "recovery", "allergies");
    if (al) await restoreAllergies(userId, al).then((ok) => ok && add("alergias"), () => skipped.push("alergias"));
    const wh = get(data, "recovery", "womenHealth");
    if (get(wh, "settings")) await saveWomenSettings(userId, get(wh, "settings")).catch(() => skipped.push("ajustes de salud de la mujer"));
    for (const l of arr(get(wh, "logs"))) {
      const { id: _id, ...entry } = l;
      void _id;
      await addHealthLog(userId, entry).then(
        () => add("registros de salud de la mujer"),
        () => skipped.push("registro de salud de la mujer"),
      );
    }
  }

  const first = await prisma.trainingSession.findFirst({ where: { userId }, orderBy: { date: "asc" }, select: { date: true } });
  if (first) await recomputeDailyLoads(userId, first.date);
  return { counts, skipped: skipped.length, skippedSample: [...new Set(skipped)].slice(0, 10) };
}
