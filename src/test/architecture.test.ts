import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { forbiddenChains, listSources } from "./architecture";

/**
 * V3-S13 · La salud cifrada (composición corporal ISAK, ciclo, salud de la mujer) no puede llegar
 * a la IA: ningún fichero de `lib/ai/**` la importa, ni directa ni transitivamente.
 */
describe("arquitectura: lib/ai no alcanza la salud cifrada", () => {
  it("hay ficheros de IA que vigilar", () => {
    expect(listSources("src/lib/ai").length).toBeGreaterThan(5);
  });

  it("ninguna cadena de imports desde lib/ai llega a lib/health/{isak,cycle,women}* ni a lib/apple-fitness", () => {
    const chains = forbiddenChains(listSources("src/lib/ai"));
    expect(chains.map((c) => c.join(" → "))).toEqual([]);
  });

  it("el detector funciona: pilla un import directo y uno transitivo", () => {
    const files: Record<string, string> = {
      "src/lib/ai/x.ts": 'import { a } from "@/lib/ai/y";\nimport("@/lib/health/women");',
      "src/lib/ai/y.ts": 'export { c } from "../health/cycle-service";',
    };
    const read = (p: string) => files[p] ?? "";
    const exists = (p: string) => p in files;
    const chains = forbiddenChains(["src/lib/ai/x.ts"], read, exists).map((c) => c.at(-1));
    expect(chains.sort()).toEqual(["src/lib/health/cycle-service", "src/lib/health/women"]);
  });

  it("pilla un import de lib/recovery/health-sync (v3.1 B: Apple Salud no va a la IA)", () => {
    const read = () => 'import { x } from "@/lib/recovery/health-sync-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/recovery/health-sync-service"]);
  });

  it("pilla un import de lib/nutrition/energy (Bloque NE: el basal usa peso y, con Cunningham, el ISAK; no va a la IA)", () => {
    const read = () => 'import { energyOverview } from "@/lib/nutrition/energy-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/nutrition/energy-service"]);
  });

  it("pilla un import de lib/nutrition/expenditure (v3.2 M: el gasto adaptativo usa el peso y no va a la IA)", () => {
    const read = () => 'import { expenditureFor } from "@/lib/nutrition/expenditure-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/nutrition/expenditure-service"]);
  });

  it("pilla un import de lib/health/biomarker (NC9: biometría propia cifrada, sin IA)", () => {
    const read = () => 'import { listBiomarkers } from "@/lib/health/biomarker-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/health/biomarker-service"]);
  });

  it("pilla un import de lib/nutrition/allergy y pro-notes (NC14: alergias cifradas y notas privadas, sin IA)", () => {
    const a = () => 'import { profileTagsOf } from "@/lib/nutrition/allergy-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], a, () => false).map((c) => c.at(-1))).toEqual(["src/lib/nutrition/allergy-service"]);
    const n = () => 'import { listProNotes } from "@/lib/nutrition/pro-notes-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], n, () => false).map((c) => c.at(-1))).toEqual(["src/lib/nutrition/pro-notes-service"]);
  });

  it("NC14: las notas privadas solo las toca su servicio, su API y la página de la profesional; ninguna exportación las lee", () => {
    const ALLOWED = [/^src\/lib\/nutrition\/pro-notes-service/, /^src\/app\/api\/coach\/athletes\/\[id\]\/notes\//, /^src\/app\/\(app\)\/coach\/athletes\/\[id\]\/nutricion\//, /^src\/components\/nutrition\/pro-notes\.tsx$/, /^src\/lib\/nutrition\/allergies\.int\.test\.ts$/, /^src\/generated\//, /^src\/lib\/privacy\//, /^src\/lib\/account\/(service|restore)\.ts$/, /^src\/lib\/security\/rotate\.ts$/ /* v3.10.1: solo vuelve a cifrar, no devuelve el contenido */];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /proClientNote|pro-notes-service/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    for (const f of ["src/lib/account/service.ts", "src/lib/account/restore.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/proClientNote|pro-notes-service/);
  });

  it("pilla un import de lib/recovery/morning (v3.8 AT5: control de la mañana cifrado, sin IA)", () => {
    const read = () => 'import { morningForRules } from "@/lib/recovery/morning-service";\nimport { hrvMean } from "@/lib/recovery/morning";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/recovery/morning", "src/lib/recovery/morning-service"]);
  });

  it("v3.8 AT5: el control de la mañana solo lo leen su servicio, su API y su página, los avisos y la exportación (ni informe, ni .ics, ni IA)", () => {
    const ALLOWED = [
      /^src\/lib\/recovery\/morning/,
      /^src\/lib\/privacy\/health-(erase|tables)\.ts$/, // v3.15: borrarlo todo al retirar el consentimiento (no lee nada)
      // v3.8 AT6: el dolor por sesión usa las zonas propias (`bodyZone`) y su cierre las lista
      /^src\/lib\/recovery\/session-pain/,
      /^src\/lib\/training\/close-(view|service)\.ts$/,
      /^src\/app\/\(app\)\/training\/\[id\]\/(cerrar|dolor)\//,
      /^src\/components\/training\/(pain-|session-close)/,
      /^src\/lib\/rules\/alerts-service\.ts$/,
      /^src\/lib\/today\/athlete-service\.ts$/, // AT8: «Hoy» de la dueña
      /^src\/lib\/training\/week-export-service\.ts$/, // AT10: exportar la semana, solo la dueña y solo con sensitive=1
      /^src\/lib\/planning\/compete-service\.ts$/, // AT11: condiciones para competir (dolor de zona), solo la dueña
      /^src\/lib\/account\/(service|export-modules)\.ts$/,
      /^src\/generated\/prisma\//,
      /^src\/app\/api\/recovery\/morning\//,
      /^src\/app\/\(app\)\/recovery\/manana\//,
      /^src\/components\/recovery\/morning-/,
      // «Mis reglas»: nombres de las zonas propias como opciones de las reglas (solo la dueña)
      /^src\/app\/\(app\)\/settings\/reglas\//,
      /^src\/lib\/security\/rotate\.ts$/, // v3.10.1: rotación de claves (solo vuelve a cifrar, no devuelve el contenido)
    ];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /recovery\/morning|morningCheck|bodyZone|morningSymptom/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    // `rules-service` lo importa la IA: no puede leer la mañana (los avisos que la usan viven en `alerts-service`)
    expect(readFileSync("src/lib/rules/rules-service.ts", "utf8")).not.toMatch(/morning|alerts-service/);
  });

  it("v3.9 AT11: las condiciones para competir (salud) solo las leen «Hoy», la cuenta atrás y «Mis reglas» de la dueña; la IA no", () => {
    const read = () => 'import { nextCompeteStatus } from "@/lib/planning/compete-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/planning/compete-service"]);
    const ALLOWED = [
      /^src\/lib\/planning\/compete-service\.ts$/,
      /^src\/app\/\(app\)\/\(home\)\/page\.tsx$/,
      /^src\/app\/\(app\)\/planning\/competition\/\[id\]\/page\.tsx$/,
      /^src\/app\/\(app\)\/settings\/reglas\/page\.tsx$/,
      /^src\/components\/planning\/compete-status\.tsx$/, // solo el tipo
    ];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /planning\/compete-service/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    // el evaluador es puro: no lee nada
    expect(readFileSync("src/lib/planning/competition.ts", "utf8")).not.toMatch(/from\s+["'][^"']*(prisma|server-only|recovery\/)/);
  });

  it("pilla un import de lib/recovery/body-measures (v3.8 AT7a: medidas y fotos del domingo cifradas, sin IA)", () => {
    const read = () => 'import { listMeasures } from "@/lib/recovery/body-measures-service";\nimport { weeklyTrend } from "@/lib/recovery/body-measures";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/recovery/body-measures", "src/lib/recovery/body-measures-service"]);
  });

  it("v3.8 AT7a: medidas y fotos de progreso solo las tocan su servicio, sus rutas y su página, Ajustes, el planificador, la exportación y el mantenimiento (ni informe, ni .ics, ni IA, ni entrenadora)", () => {
    const ALLOWED = [
      /^src\/lib\/recovery\/body-measures/,
      /^src\/lib\/privacy\/health-(erase|tables)\.ts$/, // v3.15: borrarlo todo al retirar el consentimiento (no lee nada)
      /^src\/lib\/training\/week-export-service\.ts$/, // AT10: exportar la semana, solo la dueña y solo con sensitive=1
      /^src\/lib\/nutrition\/measure-adjust/, // AT7b: lee las medidas para proponer un borrador de kcal (solo la dueña)
      /^src\/app\/api\/nutrition\/measure-adjust\//,
      /^src\/app\/api\/recovery\/(body|progress-photos)\//,
      /^src\/app\/\(app\)\/recovery\/(domingo|body)\//,
      /^src\/components\/recovery\/(body-form|progress-photos)\.tsx$/,
      /^src\/components\/settings\/progress-photo-settings\.tsx$/,
      /^src\/app\/\(app\)\/settings\/page\.tsx$/,
      /^src\/lib\/scheduler\.ts$/,
      /^src\/lib\/account\/(service|restore|export-modules)\.ts$/,
      // mantenimiento: rotación de la clave y revisión de ficheros huérfanos (solo rutas, nunca el contenido)
      /^src\/lib\/security\/rotate\.ts$/,
      /^src\/lib\/admin\/ops\.ts$/,
      /^src\/generated\/prisma\//,
    ];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /recovery\/body-measures|bodyMeasure\b|progressPhoto\b|progress-photos/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    // el ISAK va aparte: el domingo no lo lee ni lo escribe
    for (const f of ["src/lib/recovery/body-measures.ts", "src/lib/recovery/body-measures-service.ts", "src/app/(app)/recovery/domingo/page.tsx"]) expect(readFileSync(f, "utf8")).not.toMatch(/from\s+["'][^"']*isak|prisma\.bodyComposition/);
    // nada escribe ya la columna en claro: solo `sealed` (la limpieza la deja en null)
    expect(readFileSync("src/lib/recovery/body-measures-service.ts", "utf8")).not.toMatch(/data:\s*\{\s*girths/);
  });

  it("v3.16 V1: los vídeos de lanzamientos solo los tocan su servicio, sus rutas, la sesión de la dueña y el mantenimiento (ni IA, ni informe, ni .ics, ni entrenadora, club, fichas o enlaces)", () => {
    const read = () => 'import { readThrowVideo } from "@/lib/training/throw-video-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/training/throw-video-service"]);
    const ALLOWED = [
      /^src\/lib\/training\/throw-video/,
      /^src\/lib\/training\/service\.ts$/, // al editar, suelta los de intentos que ya no están (no lee el contenido)
      /^src\/lib\/planning\/plan-import\/service\.ts$/, // no retira una sesión con vídeos (solo los cuenta)
      /^src\/lib\/account\/(service|trash)\.ts$/,
      /^src\/lib\/(security\/rotate|admin\/ops|scheduler)\.ts$/,
      /^src\/app\/api\/training\/throw-videos\//,
      /^src\/app\/\(app\)\/training\/\[id\]\/page\.tsx$/,
      /^src\/components\/training\/throw-video/,
      /^src\/app\/\(app\)\/training\/videos\//, // v3.17 V2: comparar, solo la dueña
      // v3.28: la entrenadora con la que se comparte un vídeo (nunca el club), la baja del vínculo y «dejar de compartir todos»
      /^src\/app\/api\/coach\/(videos\/|links\/\[id\]\/route\.ts$)/,
      /^src\/app\/\(app\)\/coach\/videos\//,
      /^src\/app\/\(app\)\/settings\/privacy\/page\.tsx$/,
      /^src\/test\/isolation-owned-routes\.ts$/, // solo el nombre de la ruta
      /^src\/generated\/prisma\//,
    ];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /training\/throw-video|throwVideo(Share|Comment)?\b|throw-videos/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("v3.28: ni la IA, ni los clubes, ni el panel de la entrenadora, ni los informes o enlaces llegan a los vídeos compartidos", () => {
    const roots = listSources("src").filter((f) => /^src\/lib\/(ai|clubs|report|managed|coach)\/|^src\/app\/(api|\(app\))\/clubs\/|^src\/app\/api\/(shared|report|ai|ai-plan)\//.test(f) && !/\.test\.ts$/.test(f));
    expect(roots.length).toBeGreaterThan(40);
    const bad = roots.filter((f) => /throwVideo|throw-video|sharedVideos|videoComments|COACH_VIDEO/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    expect(forbiddenChains(roots.filter((f) => /^src\/lib\/ai\//.test(f))).filter((c) => /throw-video/.test(c.at(-1)!))).toEqual([]);
  });

  it("v3.18 V3: ni el informe semanal, ni los calendarios .ics, ni la IA llegan a las medidas del vídeo por ningún import", () => {
    const roots = listSources("src").filter((f) => /\/ics\/(\[token\]\/)?route\.ts$|coach\/weekly\/route\.ts$|^src\/lib\/(ai|report)\//.test(f) && !/\.test\.ts$/.test(f));
    expect(roots.filter((f) => /\/ics\//.test(f)).length).toBeGreaterThanOrEqual(3);
    expect(forbiddenChains(roots).filter((c) => /throw-video/.test(c.at(-1)!))).toEqual([]);
  });

  it("pilla un import de lib/recovery/session-pain (v3.8 AT6: dolor por sesión cifrado, sin IA)", () => {
    const read = () => 'import { savePain } from "@/lib/recovery/session-pain-service";\nimport { followUpDue } from "@/lib/recovery/session-pain";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/recovery/session-pain", "src/lib/recovery/session-pain-service"]);
  });

  it("v3.8 AT6: el dolor por sesión solo lo leen su servicio, sus rutas y páginas, el escalón, los avisos, el planificador y la exportación (ni informe, ni .ics, ni IA)", () => {
    const ALLOWED = [
      /^src\/lib\/recovery\/session-pain/,
      /^src\/lib\/privacy\/health-(erase|tables)\.ts$/, // v3.15: borrarlo todo al retirar el consentimiento (no lee nada)
      /^src\/lib\/recovery\/return-step-service\.ts$/,
      /^src\/lib\/today\/athlete-service\.ts$/, // AT8: «Hoy» de la dueña (solo «pendiente», sin valores)
      /^src\/lib\/rules\/(alerts-service|engine)\.ts$/, // el motor es puro: recibe los datos, no los lee
      /^src\/lib\/training\/close-service\.ts$/,
      /^src\/lib\/training\/week-export-service\.ts$/, // AT10: exportar la semana, solo con sensitive=1
      /^src\/lib\/scheduler\.ts$/,
      /^src\/lib\/account\/service\.ts$/,
      /^src\/generated\/prisma\//,
      /^src\/app\/api\/training\/sessions\/\[id\]\/(close|pain)\//,
      /^src\/app\/\(app\)\/training\/\[id\]\/dolor\//,
      /^src\/components\/training\/pain-/,
      /^src\/lib\/security\/rotate\.ts$/, // v3.10.1: rotación de claves (solo vuelve a cifrar, no devuelve el contenido)
    ];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /recovery\/session-pain|\.sessionPain\b/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
    // `rules-service` lo importa la IA: no puede leer el dolor por sesión
    expect(readFileSync("src/lib/rules/rules-service.ts", "utf8")).not.toMatch(/recovery\/session-pain|\.sessionPain\b|alerts-service/);
  });

  it("NC9: solo la dueña lee la biometría: ni coach, clubes, informe, .ics ni compartidos importan lib/health/biomarker*", () => {
    const ALLOWED = [/^src\/lib\/health\/biomarker/, /^src\/lib\/charts\/(charts-service|build)\.ts$/, /^src\/lib\/account\/(service|restore)\.ts$/, /^src\/app\/api\/health\/biomarkers\//, /^src\/app\/\(app\)\/nutrition\/biometria\//, /^src\/components\/health\//];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /health\/biomarker/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("pilla un import de lib/charts (NC5: gráficos personalizados con ISAK y báscula, solo de la dueña, sin IA)", () => {
    const read = () => 'import { buildPanels } from "@/lib/charts/build";\nimport { chartsData } from "@/lib/charts/charts-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/charts/build", "src/lib/charts/charts-service"]);
  });

  it("pilla un import de lib/nutrition/report y nutrient-goals (NC4: objetivos e informe solo de la dueña, sin IA)", () => {
    const read = () => 'import { nutritionReport } from "@/lib/nutrition/report-service";\nimport { effectiveGoals } from "@/lib/nutrition/nutrient-goals";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/nutrition/nutrient-goals", "src/lib/nutrition/report-service"]);
  });

  it("pilla un import de scores, suggestions y rich-in (NC6: puntuaciones y sugerencias solo de la dueña, sin IA)", () => {
    const read = () => 'import { allScores } from "@/lib/nutrition/scores";\nimport { todayGaps } from "@/lib/nutrition/suggestions";\nimport { richIn } from "@/lib/nutrition/rich-in";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/nutrition/rich-in", "src/lib/nutrition/scores", "src/lib/nutrition/suggestions"]);
  });

  it("pilla un import de nutrition/advisor y trends (NC11: el asesor vive en lib/nutrition, lib/ai no lo importa)", () => {
    const read = () => 'import { adviceFor } from "@/lib/nutrition/advisor-ai";\nimport { weeklyTrends } from "@/lib/nutrition/trends";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/nutrition/advisor-ai", "src/lib/nutrition/trends"]);
  });

  it("NC11: lo que se le da a la IA local (facts, tendencias, redacción) no importa salud cifrada, recuperación ni energía", () => {
    const BAD = /from\s+["']@\/lib\/(health\/(isak|cycle|women|ffm|biomarker|series|glucose|apple-energy)|recovery|nutrition\/(availability|energy|weight-goal|fasting|recurring|expenditure|remaining))/;
    for (const f of ["advisor-facts", "advisor-rules", "advisor-redact", "trends"]) expect(readFileSync(`src/lib/nutrition/${f}.ts`, "utf8"), f).not.toMatch(BAD);
  });

  it("NC12: la vista de la profesional y lo compartido no importan salud cifrada, recuperación, energía, ayuno ni recurrentes", () => {
    const BAD = /from\s+["']@\/lib\/(health\/|recovery|nutrition\/(availability|energy|weight-goal|fasting|recurring|expenditure|remaining|diet-)|charts\/)/;
    for (const f of ["pro-view", "share", "share-service"]) expect(readFileSync(`src/lib/nutrition/${f}.ts`, "utf8"), f).not.toMatch(BAD);
    const read = () => 'import { proNutritionDay } from "@/lib/nutrition/pro-view";\nimport { claimShare } from "@/lib/nutrition/share-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/nutrition/pro-view", "src/lib/nutrition/share-service"]);
  });

  it("pilla un import de lib/apple-fitness (v3.1: sus datos no van a la IA)", () => {
    const read = () => 'import { listPending } from "@/lib/apple-fitness/inbox-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/apple-fitness/inbox-service"]);
  });

  it("no da falsos positivos con rutas parecidas", () => {
    const read = () => 'import "@/lib/health/safety-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false)).toEqual([]);
  });
});

/**
 * v3.3 E1 · Suite de entrenadora: una ficha gestionada (atleta sin cuenta) es un `User` sin acceso. Toda consulta que RECORRE
 * usuarias (cron, push, informes, rotación de claves, panel de admin…) debe excluirla con `notManaged`; una consulta por
 * lista de ids (`id: { in: … }`) ya viene acotada por quien la llama y no barre. Un filtro olvidado no rompe nada visible,
 * pero mandaría trabajo o IA a una ficha: por eso lo vigila un test y no la memoria.
 */
describe("arquitectura: los barridos de usuarias excluyen las fichas gestionadas", () => {
  const callsOf = (src: string): string[] => {
    const out: string[] = [];
    for (const m of src.matchAll(/prisma\.user\.(findMany|count|groupBy)\(/g)) {
      let depth = 1;
      let i = (m.index ?? 0) + m[0].length;
      const start = i;
      while (i < src.length && depth > 0) {
        const c = src[i++];
        if (c === "(") depth++;
        else if (c === ")") depth--;
      }
      out.push(src.slice(start, i));
    }
    return out;
  };
  const sweeps = (src: string) => callsOf(src).filter((c) => !/notManaged|id:\s*\{\s*in:/.test(c));

  it("el detector funciona: pilla un barrido sin filtro y deja pasar los filtrados y los de lista de ids", () => {
    expect(sweeps("prisma.user.findMany({ where: { role: 'ADMIN' } })")).toHaveLength(1);
    expect(sweeps("prisma.user.findMany({ where: { ...notManaged, role: 'ADMIN' } })")).toHaveLength(0);
    expect(sweeps("prisma.user.findMany({ where: { id: { in: ids } } })")).toHaveLength(0);
  });

  it("ningún barrido de usuarias del código de la app se deja sin filtrar", () => {
    const files = [...listSources("src/lib"), ...listSources("src/app")].filter((f) => !/\.test\.|\/generated\//.test(f));
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      if (sweeps(text).length) offenders.push(f);
    }
    // `users.ts` solo cuenta si hay alguna cuenta (alta del primer ADMIN): una ficha exige una entrenadora previa, así que no cambia el resultado
    expect(offenders.filter((f) => !f.endsWith("src/lib/auth/users.ts"))).toEqual([]);
  });
});

describe("NC10a · la báscula nunca llega al ISAK ni a la IA", () => {
  it("pilla un import de lib/health/ffm desde la IA (la MLG sale del ISAK cifrado)", () => {
    const read = () => 'import { fatFreeMass } from "@/lib/health/ffm-service";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1))).toEqual(["src/lib/health/ffm-service"]);
  });

  it("Apple/Zepp solo escriben en RecoveryMetrics: ni lib/recovery, ni apple-fitness ni integrations importan isak-service ni llaman a saveBodyComposition", () => {
    const files = ["src/lib/recovery", "src/lib/apple-fitness", "src/lib/integrations"].flatMap((d) => listSources(d));
    expect(files.length).toBeGreaterThan(5);
    const bad = files.filter((f) => /isak-service|saveBodyComposition|saveBodyCompositionBatch/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("pilla un import de las series de Apple Salud (NC10: solo los pasos pueden llegar a la IA, por lib/health/steps)", () => {
    const read = () => 'import { ingestSeries } from "@/lib/health/series-service";\nimport { compareAppleEnergy } from "@/lib/health/apple-energy";\nimport { glucoseSummaryText } from "@/lib/health/glucose";\nimport { weeklySteps } from "@/lib/health/steps";';
    expect(forbiddenChains(["src/lib/ai/x.ts"], read, () => false).map((c) => c.at(-1)).sort()).toEqual(["src/lib/health/apple-energy", "src/lib/health/glucose", "src/lib/health/series-service"]);
  });

  it("NC10: lib/health/steps solo lee `steps`: nada de FC, temperatura, glucosa, SpO2, respiración ni energía", () => {
    const code = readFileSync("src/lib/health/steps.ts", "utf8");
    expect(code).not.toMatch(/hrAvg|hrMin|hrMax|tempC|respRate|spo2|glucose|activeKcal|basalKcal/);
  });

  it("NC10: la temperatura no se cruza con el ciclo: ni lib/health/cycle* ni women* tocan las series, y las series no tocan el ciclo", () => {
    const cyc = listSources("src/lib/health").filter((f) => /\/(cycle|women)/.test(f));
    expect(cyc.length).toBeGreaterThan(1);
    expect(cyc.filter((f) => /health\/series|healthDaily|HealthDaily|tempC/.test(readFileSync(f, "utf8")))).toEqual([]);
    const ser = ["src/lib/health/series.ts", "src/lib/health/series-service.ts", "src/lib/health/apple-energy.ts"];
    expect(ser.filter((f) => /cycle|women|menstrual/i.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")))).toEqual([]);
  });

  it("NC10: solo la dueña lee las series: ni coach, clubes, informe, .ics ni compartidos importan lib/health/(series|glucose|apple-energy)", () => {
    const ALLOWED = [/^src\/lib\/health\//, /^src\/lib\/recovery\/health-sync/, /^src\/lib\/nutrition\/(day-view|energy-apple)\.ts$/, /^src\/app\/api\/recovery\/(import\/glucose|import\/days|apple-health)\//, /^src\/app\/\(app\)\/\(home\)\//, /^src\/app\/\(app\)\/nutrition\//, /^src\/components\//];
    const bad = listSources("src").filter((f) => !ALLOWED.some((a) => a.test(f)) && /health\/(series|glucose|apple-energy)/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});


describe("v3.7 AT1a · reglas sin valores por defecto", () => {
  const LEGACY = ["squeezeMax", "heelMax", "feelingPainMax", "weightGainWeekKg", "weightBlockKg", "weightMinKg", "bodyFatBlockPts", "throwCapRatio", "throwMinHours", "sprintVolumeRatio", "kmRampPct", "kmRampMinKm", "jumpCapRatio", "hrvDropPct", "videoMinPct", "monotonyMax", "sleepDebtMaxH"];

  it("el catálogo es puro: solo importa zod (nada de BD, prefs ni datos personales)", () => {
    const code = readFileSync("src/lib/rules/catalog.ts", "utf8");
    expect([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["zod"]);
  });

  it("el motor no lee umbrales de prefs: solo recorre reglas activas", () => {
    const code = readFileSync("src/lib/rules/engine.ts", "utf8");
    expect(code).not.toMatch(/from "\.\/prefs"|prefs\./);
  });

  it("ningún fichero de la app lee los umbrales antiguos de prefs (la fuente es AthleteRule)", () => {
    const re = new RegExp(`\\b(prefs|p)\\.(${LEGACY.join("|")})\\b`);
    const bad = listSources("src").filter((f) => f !== "src/lib/rules/prefs.ts" && re.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });

  it("los textos genéricos del motor no nombran zonas del cuerpo ni pautas con cifras fijas", () => {
    const code = readFileSync("src/lib/rules/engine.ts", "utf8");
    expect(code).not.toMatch(/aductor|talón|codo|cruces por|72 h|12 lanzamientos|7 por semana|desde parado|fisioterapeuta/i);
  });
});

describe("v3.7 AT1b · private/ lo sube la usuaria, el servidor nunca lo lee", () => {
  it("nada en src/ ni scripts de servidor abre private/ (y .gitignore lo ignora)", () => {
    const bad = listSources("src").filter((f) => /["'`]\.?\/?private\//.test(readFileSync(f, "utf8")) && !f.endsWith("architecture.test.ts"));
    expect(bad).toEqual([]);
    const gi = readFileSync(".gitignore", "utf8").split("\n");
    expect(gi).toContain("private/");
    expect(gi).toContain("private/*.json");
  });
});
