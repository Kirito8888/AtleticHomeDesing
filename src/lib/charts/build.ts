/**
 * v3.4 NC5 · Paneles de «Gráficos» a partir de datos ya leídos. Puro: sin BD ni IA.
 * Reglas:
 * - **Sin dato = null, nunca 0** (en la gráfica y en la tabla). Un día sin tomas no es un día de 0 kcal.
 * - La báscula (`bodyCompSource === "APPLE_BIA"`) es una serie propia: línea de media de 7 días con banda de ±2 (NC10a);
 *   el ISAK son puntos aparte (y solo si llega `isak`, que es null para quien no es la dueña); lo anotado a mano, otra serie.
 *   Cada una en su columna: nunca se mezclan ni se unen.
 * - La VFC rMSSD y la SDNN de Apple van en paneles distintos.
 */
import { trendWord } from "@/lib/charts/alt-text";
import { biomarkerPanelId, MAX_RANGE_DAYS, nutrientPanelId, panelBiomarker, panelNutrient, sanitizeSelection } from "@/lib/charts/series";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { formatDate, formatNum } from "@/lib/format";
import { type BiomarkerKind, type BiomarkerValue, chartValue, SCALE_MAX } from "@/lib/health/biomarkers";
import { BIA_BAND_PTS, BIA_LABEL, biaBand } from "@/lib/health/bia-chart";
import { NUTRIENT_KEYS, type NutrientKey, type NutrientMap, nutrientDef } from "@/lib/nutrition/nutrients";

export type Meal = { date: string; kcal: number; proteinG: number; carbsG: number; fatG: number; nutrients: NutrientMap };
export type Metric = {
  date: string;
  sleepHours: number | null;
  hrvRmssdMs: number | null;
  hrvSdnnMs: number | null;
  restingHr: number | null;
  bodyWeightKg: number | null;
  bodyFatPct: number | null;
  leanMassKg: number | null;
  bodyCompSource: string | null;
  readinessScore: number | null;
  fatigue: number | null;
  stress: number | null;
  mood: number | null;
};
/** NC10 · Series diarias de Apple Salud (`HealthDaily`). Solo la dueña. */
export type DailyChart = {
  date: string;
  steps: number | null;
  hrAvg: number | null;
  hrMin: number | null;
  hrMax: number | null;
  tempC: number | null;
  respRate: number | null;
  spo2Avg: number | null;
  glucoseAvg: number | null;
  glucoseMin: number | null;
  glucoseMax: number | null;
  activeKcal: number | null;
  basalKcal: number | null;
};
export type IsakChartPoint = { date: string; fatPct: number; leanKg: number };
/** NC9 · Marcadores propios (cifrados): null para quien no es la dueña o sin clave de cifrado. */
export type BiomarkerChart = { id: string; name: string; unit: string; kind: BiomarkerKind; points: { date: string; value: BiomarkerValue }[] };
/** Unidad en la que la dueña lee la glucosa (se guarda en mg/dL). La da la página: `lib/charts` no importa las series de salud. */
export type GlucoseReading = { label: string; read: (mgdl: number) => number };
export type ChartInput = { from: string; to: string; meals: Meal[]; metrics: Metric[]; isak: IsakChartPoint[] | null; biomarkers?: BiomarkerChart[] | null; daily?: DailyChart[]; glucose?: GlucoseReading };

export type SeriesSpec = {
  key: string;
  label: string;
  /** Color fijo por rol: `--series-1..3`. */
  slot: 1 | 2 | 3;
  mark: "line" | "dashed" | "points";
  shape?: "circle" | "square";
  /** Une los huecos (solo medidas continuas; nunca nutrición ni puntos). */
  connect?: boolean;
};
export type ChartRow = { date: string } & Record<string, number | null | [number, number] | string>;
export type Panel = {
  id: string;
  title: string;
  unit: string;
  series: SeriesSpec[];
  band?: { key: "band"; label: string };
  rows: ChartRow[];
  summary: string;
  empty: boolean;
  note?: string;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function rangeOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = dateOnly(from), end = dateOnly(to); d <= end && out.length <= MAX_RANGE_DAYS; d = addDays(d, 1)) out.push(toIsoDay(d));
  return out;
}

export type DayNutrition = { entries: number; kcal: number; proteinG: number; carbsG: number; fatG: number; nutrients: Partial<Record<NutrientKey, number>> };

/** Suma por día de las tomas. Un nutriente solo está si alguna toma del día lo trae (si no, ausente = «sin datos»). */
export function dailyNutrition(meals: Meal[]): Map<string, DayNutrition> {
  const by = new Map<string, DayNutrition>();
  for (const m of meals) {
    const d = by.get(m.date) ?? { entries: 0, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, nutrients: {} };
    d.entries += 1;
    d.kcal += m.kcal;
    d.proteinG += m.proteinG;
    d.carbsG += m.carbsG;
    d.fatG += m.fatG;
    for (const k of NUTRIENT_KEYS) {
      const v = m.nutrients[k];
      if (v != null && Number.isFinite(v)) d.nutrients[k] = (d.nutrients[k] ?? 0) + v;
    }
    by.set(m.date, d);
  }
  return by;
}

/** Nutrientes con al menos un dato en las tomas: los únicos que ofrece el selector. */
export function nutrientsWithData(meals: Meal[]): NutrientKey[] {
  const seen = new Set<NutrientKey>();
  for (const m of meals) for (const k of NUTRIENT_KEYS) if (m.nutrients[k] != null && Number.isFinite(m.nutrients[k])) seen.add(k);
  return NUTRIENT_KEYS.filter((k) => seen.has(k));
}

function summarize(series: SeriesSpec[], rows: ChartRow[], unit: string): string {
  const parts: string[] = [];
  for (const s of series) {
    const vals = rows.map((r) => r[s.key]).filter((v): v is number => typeof v === "number");
    if (!vals.length) continue;
    const u = unit ? ` ${unit}` : "";
    if (vals.length === 1) parts.push(`${s.label}: un dato, ${formatNum(vals[0])}${u}.`);
    else if (s.mark === "points") parts.push(`${s.label}: ${vals.length} mediciones, la última ${formatNum(vals.at(-1))}${u}.`);
    else parts.push(`${s.label}: de ${formatNum(vals[0])} a ${formatNum(vals.at(-1))}${u}, ${trendWord(vals[0], vals.at(-1)!)} (${vals.length} días con dato).`);
  }
  return parts.length ? parts.join(" ") : "Sin datos en este periodo.";
}

function make(p: Omit<Panel, "summary" | "empty">): Panel {
  const empty = !p.rows.some((r) => p.series.some((s) => typeof r[s.key] === "number"));
  return { ...p, summary: summarize(p.series, p.rows, p.unit), empty };
}

const simple = (id: string, title: string, unit: string, days: string[], by: Map<string, number | null>, label = title): Panel =>
  make({ id, title, unit, series: [{ key: "v", label, slot: 1, mark: "line", connect: true }], rows: days.map((date) => ({ date, v: by.get(date) ?? null })) });

export function buildPanels(selectionRaw: unknown, input: ChartInput): Panel[] {
  const { from, to } = input;
  const days = rangeOf(from, to);
  const inRange = (d: string) => d >= from && d <= to;
  const nutr = dailyNutrition(input.meals.filter((m) => inRange(m.date)));
  const metric = new Map(input.metrics.map((m) => [m.date, m]));
  const col = (pick: (m: Metric) => number | null) => new Map(days.map((d) => [d, metric.get(d) ? pick(metric.get(d)!) : null]));
  const daily = new Map((input.daily ?? []).map((d) => [d.date, d]));
  const dcol = (pick: (d: DailyChart) => number | null) => new Map(days.map((d) => [d, daily.get(d) ? pick(daily.get(d)!) : null]));
  /** Una magnitud, hasta 3 series (media/mín./máx.): sin dato = null, nunca 0. */
  const multi = (id: string, title: string, unit: string, ds: string[], parts: Array<[string, (d: DailyChart) => number | null]>): Panel =>
    make({
      id,
      title,
      unit,
      series: parts.map(([label], i) => ({ key: `s${i}`, label, slot: (i + 1) as 1 | 2 | 3, mark: "line" as const, connect: true })),
      rows: ds.map((date) => ({ date, ...Object.fromEntries(parts.map(([, f], i) => [`s${i}`, daily.get(date) ? f(daily.get(date)!) : null])) })),
    });
  const out: Panel[] = [];

  for (const id of sanitizeSelection(selectionRaw)) {
    const bioId = panelBiomarker(id);
    if (bioId) {
      const b = input.biomarkers?.find((x) => x.id === bioId);
      if (b) out.push(biomarkerPanel(b, days));
      continue;
    }
    const k = panelNutrient(id);
    if (k) {
      const def = nutrientDef(k);
      const rows = days.map((date) => ({ date, v: nutr.get(date)?.nutrients[k] != null ? r1(nutr.get(date)!.nutrients[k]!) : null }));
      out.push(make({ id: nutrientPanelId(k), title: `${def.label} (${def.unit})`, unit: def.unit, series: [{ key: "v", label: def.label, slot: 1, mark: "line" }], rows }));
      continue;
    }
    switch (id) {
      case "macros":
        out.push(
          make({
            id,
            title: "Macros (g)",
            unit: "g",
            series: [
              { key: "protein", label: "Proteínas", slot: 1, mark: "line" },
              { key: "carbs", label: "Hidratos (netos)", slot: 2, mark: "line" },
              { key: "fat", label: "Grasas", slot: 3, mark: "line" },
            ],
            rows: days.map((date) => {
              const d = nutr.get(date);
              return { date, protein: d ? r1(d.proteinG) : null, carbs: d ? r1(d.carbsG) : null, fat: d ? r1(d.fatG) : null };
            }),
          }),
        );
        break;
      case "kcal":
        out.push(make({ id, title: "Calorías (kcal)", unit: "kcal", series: [{ key: "v", label: "Calorías", slot: 1, mark: "line" }], rows: days.map((date) => ({ date, v: nutr.get(date) ? Math.round(nutr.get(date)!.kcal) : null })) }));
        break;
      case "weight":
        out.push(simple(id, "Peso (kg)", "kg", days, col((m) => m.bodyWeightKg), "Peso"));
        break;
      case "sleep":
        out.push(simple(id, "Sueño (h)", "h", days, col((m) => m.sleepHours), "Sueño"));
        break;
      case "hrvRmssd":
        out.push(simple(id, "VFC rMSSD (ms)", "ms", days, col((m) => m.hrvRmssdMs), "VFC (rMSSD)"));
        break;
      case "hrvSdnn":
        out.push(simple(id, "VFC de Apple, SDNN (ms)", "ms", days, col((m) => m.hrvSdnnMs), "VFC (SDNN)"));
        break;
      case "restingHr":
        out.push(simple(id, "FC en reposo (lpm)", "lpm", days, col((m) => m.restingHr), "FC en reposo"));
        break;
      case "steps":
        out.push(simple(id, "Pasos (Apple Salud)", "pasos", days, dcol((d) => d.steps), "Pasos"));
        break;
      case "hr":
        out.push(multi(id, "FC del día (lpm)", "lpm", days, [["Media", (d) => d.hrAvg], ["Mínima", (d) => d.hrMin], ["Máxima", (d) => d.hrMax]]));
        break;
      case "temp":
        out.push(simple(id, "Temperatura corporal (°C)", "°C", days, dcol((d) => d.tempC), "Temperatura"));
        break;
      case "respRate":
        out.push(simple(id, "Frecuencia respiratoria (rpm)", "rpm", days, dcol((d) => d.respRate), "Respiración"));
        break;
      case "spo2":
        out.push(simple(id, "SpO2 media (%)", "%", days, dcol((d) => d.spo2Avg), "SpO2"));
        break;
      case "glucose":
      {
        const label = input.glucose?.label ?? "mg/dL";
        const read = (v: number | null) => (v == null ? null : (input.glucose?.read(v) ?? v));
        out.push(multi(id, `Glucosa del día (${label})`, label, days, [["Media", (d) => read(d.glucoseAvg)], ["Mínima", (d) => read(d.glucoseMin)], ["Máxima", (d) => read(d.glucoseMax)]]));
        break;
      }
      case "appleEnergy":
        out.push(multi(id, "Energía de Apple Salud (kcal)", "kcal", days, [["Activa", (d) => d.activeKcal], ["Basal", (d) => d.basalKcal]]));
        break;
      case "readiness":
        out.push(simple(id, "Readiness (0-100)", "", days, col((m) => m.readinessScore), "Readiness"));
        break;
      case "wellness":
        out.push(
          make({
            id,
            title: "Fatiga, estrés y ánimo (1-5)",
            unit: "",
            series: [
              { key: "fatigue", label: "Fatiga", slot: 1, mark: "line", connect: true },
              { key: "stress", label: "Estrés", slot: 2, mark: "line", connect: true },
              { key: "mood", label: "Ánimo", slot: 3, mark: "line", connect: true },
            ],
            rows: days.map((date) => ({ date, fatigue: metric.get(date)?.fatigue ?? null, stress: metric.get(date)?.stress ?? null, mood: metric.get(date)?.mood ?? null })),
          }),
        );
        break;
      case "bodyFat":
        out.push(bodyPanel({ id, title: "% de grasa", unit: "%", days, input, valueOf: (m) => m.bodyFatPct, isakOf: (p) => p.fatPct, isakLabel: "ISAK (grasa %)", manualLabel: "Grasa anotada a mano", bandLabel: `Banda ±${BIA_BAND_PTS} puntos`, bandWidth: BIA_BAND_PTS }));
        break;
      case "leanMass":
        out.push(bodyPanel({ id, title: "Masa magra (kg)", unit: "kg", days, input, valueOf: (m) => m.leanMassKg, isakOf: (p) => p.leanKg, isakLabel: "ISAK (masa libre de grasa)", manualLabel: "Masa magra anotada a mano", bandLabel: `Banda ±${BIA_BAND_PTS} kg`, bandWidth: BIA_BAND_PTS }));
        break;
    }
  }
  return out;
}

/** Un marcador = un panel. Sin dato = null (nunca 0); el sí/no son puntos (1 = sí, 0 = no) y no se unen. */
function biomarkerPanel(b: BiomarkerChart, days: string[]): Panel {
  const by = new Map(b.points.map((p) => [p.date, chartValue(b.kind, p.value)]));
  const bool = b.kind === "bool";
  const rows: ChartRow[] = days.map((date) => ({ date, v: by.get(date) ?? null }));
  const unit = b.kind === "number" ? b.unit : "";
  const panel = make({
    id: biomarkerPanelId(b.id),
    title: `${b.name}${bool ? " (sí/no)" : b.kind === "scale" ? ` (0-${SCALE_MAX})` : unit ? ` (${unit})` : ""}`,
    unit,
    series: [{ key: "v", label: b.name, slot: 1, mark: bool ? "points" : "line", ...(bool ? { shape: "square" as const } : {}), connect: false }],
    rows,
    note: "Marcador propio: se guarda cifrado y solo lo ves tú.",
  });
  if (bool) {
    const vals = rows.map((r) => r.v).filter((v): v is number => typeof v === "number");
    if (vals.length) panel.summary = `${b.name}: sí en ${vals.filter((v) => v === 1).length} de ${vals.length} días con dato.`;
  }
  return panel;
}

function bodyPanel(o: {
  id: string;
  title: string;
  unit: string;
  days: string[];
  input: ChartInput;
  valueOf: (m: Metric) => number | null;
  isakOf: (p: IsakChartPoint) => number;
  isakLabel: string;
  manualLabel: string;
  bandLabel: string;
  bandWidth: number;
}): Panel {
  const withVal = o.input.metrics.filter((m) => o.valueOf(m) != null);
  // Báscula: SOLO `APPLE_BIA`. Lo anotado a mano (o sin origen) es otra serie y no entra en la media ni en la banda.
  const bia = biaBand(withVal.filter((m) => m.bodyCompSource === "APPLE_BIA").map((m) => ({ date: m.date, value: o.valueOf(m)! })), o.bandWidth);
  const biaBy = new Map(bia.map((b) => [b.date, b]));
  const manual = new Map(withVal.filter((m) => m.bodyCompSource !== "APPLE_BIA").map((m) => [m.date, o.valueOf(m)!]));
  const isak = new Map((o.input.isak ?? []).map((p) => [p.date, o.isakOf(p)]));
  const rows: ChartRow[] = o.days.map((date) => ({
    date,
    bia: biaBy.get(date)?.mean ?? null,
    band: biaBy.has(date) ? ([biaBy.get(date)!.lo, biaBy.get(date)!.hi] as [number, number]) : null,
    isak: isak.has(date) ? r1(isak.get(date)!) : null,
    manual: manual.has(date) ? manual.get(date)! : null,
  }));
  return make({
    id: o.id,
    title: o.title,
    unit: o.unit,
    series: [
      { key: "bia", label: BIA_LABEL, slot: 1, mark: "dashed", connect: true },
      { key: "isak", label: o.isakLabel, slot: 2, mark: "points", shape: "circle" },
      { key: "manual", label: o.manualLabel, slot: 3, mark: "points", shape: "square" },
    ],
    band: { key: "band", label: o.bandLabel },
    rows,
    note: o.input.isak === null ? "El ISAK es salud cifrada: no se dibuja si el servidor no tiene la clave de cifrado." : undefined,
  });
}

/** Tabla equivalente: una columna por serie (la báscula y el ISAK siempre separados), más recientes primero, «—» sin dato. */
export function panelTable(p: Panel): { columns: string[]; rows: string[][] } {
  const cols = [...p.series.map((s) => s.label), ...(p.band ? [p.band.label] : [])];
  const fmt = (v: unknown) => (typeof v === "number" ? formatNum(v) : Array.isArray(v) ? `${formatNum(v[0])}–${formatNum(v[1])}` : "—");
  const rows = p.rows
    .filter((r) => p.series.some((s) => typeof r[s.key] === "number"))
    .map((r) => [formatDate(r.date, { day: "numeric", month: "short", year: "numeric" }), ...p.series.map((s) => fmt(r[s.key])), ...(p.band ? [fmt(r.band)] : [])])
    .reverse();
  return { columns: ["Fecha", ...cols], rows };
}
