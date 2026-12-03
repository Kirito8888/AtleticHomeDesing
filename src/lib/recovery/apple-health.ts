// Apple Salud y Fitness (export.xml) → totales por día y entrenos. Puro y por trozos:
// el fichero se lee en el navegador y solo salen los totales diarios y el resumen de cada entreno.
import { fatPctFrom, glucoseFrom, glucoseUnitFactor, leanMassFrom, respRateFrom, spo2From, tempCFrom } from "@/lib/integrations/apple-units";

// La VFC de Apple es SDNN, no rMSSD: viaja como `hrvSdnnMs` y nunca se mezcla con la de Atlenza.

export type DayAgg = {
  date: string;
  sleepMin: number;
  restingHr: number | null;
  hrvSdnnMs: number | null;
  weightKg: number | null;
  /** NC10a · báscula (bioimpedancia): % de grasa y masa magra del último registro del día. */
  fatPct: number | null;
  leanMassKg: number | null;
  /** NC10 · series del día: pasos y energía (la fuente con más total), FC, temperatura, resp. y SpO2. */
  steps: number | null;
  hrAvg: number | null;
  hrMin: number | null;
  hrMax: number | null;
  tempC: number | null;
  respRate: number | null;
  spo2Avg: number | null;
  spo2Min: number | null;
  activeKcal: number | null;
  basalKcal: number | null;
};

/** NC10 · muestra de glucosa tal como la entiende `glucoseSampleSchema` (valor con unidad explícita). */
export type AppleGlucose = { at: string; value: string };

/** Lo que entiende `workoutSchema` (lib/apple-fitness/payload.ts): fechas «AAAA-MM-DD HH:mm:ss ±hhmm» tal como las da Apple. */
export type AppleWorkout = {
  type: string;
  start: string;
  end: string;
  durationMin: number;
  distanceM?: number;
  kcal?: number;
  hrAvg?: number;
  hrMax?: number;
};

type Stat = { sum: number; n: number; min: number; max: number };
type DayAcc = {
  sleep: Array<[number, number]>; rhr: number[]; hrv: number[]; weight: { ms: number; kg: number } | null; fat: { ms: number; pct: number } | null; lean: { ms: number; kg: number } | null;
  /** Acumulables por fuente (reloj + iPhone suman dos veces): al final se toma la fuente con más total. */
  steps?: Map<string, number>; active?: Map<string, number>; basal?: Map<string, number>;
  hr?: Stat; temp?: Stat; resp?: Stat; spo2?: Stat;
};
const stat = (st: Stat | undefined, v: number): Stat => (st ? { sum: st.sum + v, n: st.n + 1, min: Math.min(st.min, v), max: Math.max(st.max, v) } : { sum: v, n: 1, min: v, max: v });
const addTo = (m: Map<string, number> | undefined, src: string, v: number) => {
  const out = m ?? new Map<string, number>();
  out.set(src, (out.get(src) ?? 0) + v);
  return out;
};
const topSource = (m: Map<string, number> | undefined): number | null => (m && m.size ? Math.max(...m.values()) : null);

export type AppleState = {
  buf: string;
  days: Map<string, DayAcc>;
  workouts: AppleWorkout[];
  /** Entrenos que no se pueden enviar (sin fechas válidas o de menos de 1 minuto). */
  skipped: number;
  records: number;
  /** NC10a · grasa o masa magra fuera de rango (descartadas); NC10: también series y glucosa fuera de rango o con unidad no entendida. */
  discarded: number;
  /** NC10 · muestras de glucosa (mg/dL) con su instante tal como viene en el fichero. */
  glucose: Array<{ at: string; mgdl: number }>;
};

export const newAppleState = (): AppleState => ({ buf: "", days: new Map(), workouts: [], skipped: 0, records: 0, discarded: 0, glucose: [] });

const SCAN = /<Record\b[^>]*?\/?>|<Workout\b[^>]*?(?:\/>|>[\s\S]*?<\/Workout>)/g;
/** Un fichero normal no deja nada pendiente; más de esto sin cerrar es un fichero dañado. */
const MAX_PENDING = 8 * 1024 * 1024;

const attrRe = new Map<string, RegExp>();
function attr(tag: string, name: string): string | null {
  let re = attrRe.get(name);
  if (!re) attrRe.set(name, (re = new RegExp(`\\b${name}="([^"]*)"`)));
  return re.exec(tag)?.[1] ?? null;
}

/** «2026-10-08 07:12:00 +0200» → milisegundos (respetando el desfase). */
function toMs(s: string | null): number {
  const m = s ? /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(s.trim()) : null;
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : NaN;
}

const num = (s: string | null): number | null => {
  if (s == null || s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** Procesa un trozo de texto; los registros y entrenos cortados entre trozos se completan con el siguiente. */
export function feedApple(st: AppleState, chunk: string, from: string | null = null): void {
  st.buf += chunk;
  let end = 0;
  SCAN.lastIndex = 0;
  for (let m = SCAN.exec(st.buf); m; m = SCAN.exec(st.buf)) {
    end = SCAN.lastIndex;
    if (m[0].startsWith("<Workout")) readWorkout(st, m[0], from);
    else readRecord(st, m[0], from);
  }
  // Conserva solo lo que pueda ser el principio de un registro o entreno sin cerrar
  const rest = st.buf.slice(end);
  const open = rest.search(/<(Record|Workout)\b/);
  st.buf = open >= 0 ? (rest.length - open > MAX_PENDING ? "" : rest.slice(open)) : rest.slice(-20);
}

const SERIES_TYPES = new Set([
  "HKQuantityTypeIdentifierStepCount",
  "HKQuantityTypeIdentifierHeartRate",
  "HKQuantityTypeIdentifierBodyTemperature",
  "HKQuantityTypeIdentifierRespiratoryRate",
  "HKQuantityTypeIdentifierOxygenSaturation",
  "HKQuantityTypeIdentifierBloodGlucose",
  "HKQuantityTypeIdentifierActiveEnergyBurned",
  "HKQuantityTypeIdentifierBasalEnergyBurned",
]);

/** NC10 · Lee un registro de las series. Devuelve true si se usó. Unidades solo las que se entienden; el resto se descarta y se cuenta. */
function readSeries(st: AppleState, d: DayAcc, type: string, tag: string, endDate: string): boolean {
  const v = num(attr(tag, "value"));
  if (v == null) return false;
  const unit = attr(tag, "unit") ?? "";
  const src = attr(tag, "sourceName") ?? "";
  const bad = () => {
    st.discarded++;
    return false;
  };
  if (type === "HKQuantityTypeIdentifierBloodGlucose") {
    const f = glucoseUnitFactor(unit);
    const mgdl = f == null ? null : glucoseFrom(v * f);
    if (mgdl == null) return bad();
    st.glucose.push({ at: endDate, mgdl });
    return true;
  }
  if (type === "HKQuantityTypeIdentifierStepCount") {
    if (v < 0 || v > 200_000) return bad();
    d.steps = addTo(d.steps, src, v);
  } else if (type === "HKQuantityTypeIdentifierActiveEnergyBurned" || type === "HKQuantityTypeIdentifierBasalEnergyBurned") {
    const kcal = toKcal(v, unit);
    if (kcal == null || kcal < 0 || kcal > 20_000) return bad();
    if (type.includes("Active")) d.active = addTo(d.active, src, kcal);
    else d.basal = addTo(d.basal, src, kcal);
  } else if (type === "HKQuantityTypeIdentifierHeartRate") {
    if (v < 25 || v > 250) return bad();
    d.hr = stat(d.hr, v);
  } else if (type === "HKQuantityTypeIdentifierBodyTemperature") {
    const c = /f/i.test(unit) ? (v - 32) * (5 / 9) : v;
    const t = tempCFrom(c);
    if (t == null) return bad();
    d.temp = stat(d.temp, t);
  } else if (type === "HKQuantityTypeIdentifierRespiratoryRate") {
    const r = respRateFrom(v);
    if (r == null) return bad();
    d.resp = stat(d.resp, r);
  } else {
    const p = spo2From(v);
    if (p == null) return bad();
    d.spo2 = stat(d.spo2, p);
  }
  return true;
}

function readRecord(st: AppleState, tag: string, from: string | null) {
  const type = attr(tag, "type");
  if (
    type !== "HKCategoryTypeIdentifierSleepAnalysis" &&
    type !== "HKQuantityTypeIdentifierRestingHeartRate" &&
    type !== "HKQuantityTypeIdentifierHeartRateVariabilitySDNN" &&
    type !== "HKQuantityTypeIdentifierBodyMass" &&
    type !== "HKQuantityTypeIdentifierBodyFatPercentage" &&
    type !== "HKQuantityTypeIdentifierLeanBodyMass" &&
    !SERIES_TYPES.has(type ?? "")
  )
    return;
  const endDate = attr(tag, "endDate");
  if (!endDate) return;
  const day = endDate.slice(0, 10); // el sueño cuenta para el día en que te despiertas
  if (from && day < from) return;
  const d = st.days.get(day) ?? { sleep: [], rhr: [], hrv: [], weight: null, fat: null, lean: null };
  let used = true;
  if (SERIES_TYPES.has(type ?? "")) {
    used = readSeries(st, d, type!, tag, endDate);
    if (type === "HKQuantityTypeIdentifierBloodGlucose") {
      if (used) st.records++;
      return; // las muestras no crean un día: el agregado lo calcula el servidor
    }
  } else if (type === "HKCategoryTypeIdentifierSleepAnalysis") {
    // Solo fases de sueño («Asleep…»), no «InBed» ni «Awake»
    used = false;
    if (/Asleep/.test(attr(tag, "value") ?? "")) {
      const s = toMs(attr(tag, "startDate"));
      const e = toMs(endDate);
      if (e > s && (e - s) / 60000 < 24 * 60) {
        d.sleep.push([s, e]);
        used = true;
      }
    }
  } else {
    const v = num(attr(tag, "value"));
    if (v == null) used = false;
    else if (type === "HKQuantityTypeIdentifierRestingHeartRate") {
      if (v >= 25 && v <= 150) d.rhr.push(v);
      else used = false;
    } else if (type === "HKQuantityTypeIdentifierHeartRateVariabilitySDNN") {
      if (v >= 1 && v <= 300) d.hrv.push(v);
      else used = false;
    } else if (type === "HKQuantityTypeIdentifierBodyFatPercentage") {
      const pct = fatPctFrom(v);
      const ms = toMs(endDate);
      if (pct == null) {
        used = false;
        st.discarded++;
      } else if (!d.fat || ms >= d.fat.ms) d.fat = { ms: Number.isNaN(ms) ? 0 : ms, pct };
    } else if (type === "HKQuantityTypeIdentifierLeanBodyMass") {
      const unit = (attr(tag, "unit") ?? "kg").toLowerCase();
      const kg = leanMassFrom(unit === "lb" ? v * 0.45359237 : unit === "g" ? v / 1000 : v);
      const ms = toMs(endDate);
      if (kg == null) {
        used = false;
        st.discarded++;
      } else if (!d.lean || ms >= d.lean.ms) d.lean = { ms: Number.isNaN(ms) ? 0 : ms, kg };
    } else {
      const kg = (attr(tag, "unit") ?? "kg").toLowerCase() === "lb" ? v * 0.45359237 : v;
      const ms = toMs(endDate);
      if (kg >= 25 && kg <= 300) {
        if (!d.weight || ms >= d.weight.ms) d.weight = { ms: Number.isNaN(ms) ? 0 : ms, kg };
      } else used = false;
    }
  }
  if (!used) return;
  st.records++;
  st.days.set(day, d);
}

/** Tipos habituales en español (los que `mapActivity` ya clasifica); el resto se deja en inglés legible. */
const ACTIVITY_ES: Record<string, string> = {
  Running: "Correr",
  Walking: "Caminar",
  Hiking: "Senderismo",
  Cycling: "Ciclismo",
  Swimming: "Natación",
  Rowing: "Remo",
  Elliptical: "Elíptica",
  TraditionalStrengthTraining: "Fuerza",
  FunctionalStrengthTraining: "Fuerza funcional",
  CoreTraining: "Core",
  HighIntensityIntervalTraining: "HIIT",
  CrossTraining: "Entrenamiento cruzado",
  MixedCardio: "Cardio mixto",
  StairClimbing: "Escaladora",
  Other: "Otro",
};

export function activityName(raw: string | null): string {
  const key = (raw ?? "").replace(/^HKWorkoutActivityType/, "");
  if (!key) return "Otro";
  return ACTIVITY_ES[key] ?? key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
}

const toKm = (v: number, unit: string) => (/^mi/i.test(unit) ? v * 1.609344 : /^km/i.test(unit) ? v : /^m$/i.test(unit) ? v / 1000 : null);
const toKcal = (v: number, unit: string) => (/^kj/i.test(unit) ? v / 4.184 : /^(kcal|cal)$/i.test(unit) ? v : null);

function readWorkout(st: AppleState, xml: string, from: string | null) {
  const open = /^<Workout\b[^>]*>/.exec(xml)?.[0] ?? xml;
  const startDate = attr(open, "startDate");
  const endDate = attr(open, "endDate");
  const s = toMs(startDate);
  const e = toMs(endDate);
  if (from && (startDate ?? "").slice(0, 10) < from) return;
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) {
    st.skipped++;
    return;
  }
  // Duración: el atributo, y si falta o no cuadra, fin − inicio
  let durationMin = (e - s) / 60000;
  const dur = num(attr(open, "duration"));
  if (dur != null && dur > 0) {
    const u = (attr(open, "durationUnit") ?? "min").toLowerCase();
    const mins = u.startsWith("h") ? dur * 60 : u === "s" || u === "sec" ? dur / 60 : dur;
    if (mins >= 0.5 && mins <= 1440) durationMin = mins;
  }
  if (durationMin < 1 || durationMin > 1440) {
    st.skipped++;
    return;
  }
  const w: AppleWorkout = { type: activityName(attr(open, "workoutActivityType")), start: startDate!, end: endDate!, durationMin: round(durationMin, 2) };

  // Estadísticas (iOS 16+) o, en exportaciones antiguas, totales en el propio <Workout>
  let km: number | null = null;
  let kcal: number | null = null;
  let hrAvg: number | null = null;
  let hrMax: number | null = null;
  for (const t of xml.match(/<WorkoutStatistics\b[^>]*?\/?>/g) ?? []) {
    const type = attr(t, "type") ?? "";
    const unit = attr(t, "unit") ?? "";
    if (/^HKQuantityTypeIdentifierDistance/.test(type) && km == null) {
      const v = num(attr(t, "sum"));
      if (v != null && v > 0) km = toKm(v, unit);
    } else if (type === "HKQuantityTypeIdentifierActiveEnergyBurned") {
      const v = num(attr(t, "sum"));
      if (v != null && v > 0) kcal = toKcal(v, unit);
    } else if (type === "HKQuantityTypeIdentifierHeartRate") {
      hrAvg = num(attr(t, "average"));
      hrMax = num(attr(t, "maximum"));
    }
  }
  if (km == null) {
    const v = num(attr(open, "totalDistance"));
    if (v != null && v > 0) km = toKm(v, attr(open, "totalDistanceUnit") ?? "km");
  }
  if (kcal == null) {
    const v = num(attr(open, "totalEnergyBurned"));
    if (v != null && v > 0) kcal = toKcal(v, attr(open, "totalEnergyBurnedUnit") ?? "kcal");
  }
  if (km != null && km > 0 && km <= 1000) w.distanceM = Math.round(km * 1000);
  if (kcal != null && kcal > 0 && kcal <= 20_000) w.kcal = Math.round(kcal);
  if (hrAvg != null && hrAvg >= 30 && hrAvg <= 250) w.hrAvg = Math.round(hrAvg);
  if (hrMax != null && hrMax >= 30 && hrMax <= 250) w.hrMax = Math.round(hrMax);
  if (w.hrAvg != null && w.hrMax != null && w.hrMax < w.hrAvg) w.hrMax = w.hrAvg;
  st.workouts.push(w);
}

/** Minutos dormidos de un día: se unen los intervalos solapados (reloj + iPhone) para no contar dos veces. */
function sleepMinutes(intervals: Array<[number, number]>): number {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curS = 0;
  let curE = 0;
  for (const [s, e] of sorted) {
    if (!curE) [curS, curE] = [s, e];
    else if (s <= curE) curE = Math.max(curE, e);
    else {
      total += curE - curS;
      [curS, curE] = [s, e];
    }
  }
  if (curE) total += curE - curS;
  return total / 60000;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Días con datos (sueño hasta 16 h; FC en reposo y VFC = media del día; peso = última muestra). */
export function appleDays(st: AppleState): DayAgg[] {
  return [...st.days]
    .map(([date, d]) => ({
      date,
      steps: topSource(d.steps) != null ? Math.round(topSource(d.steps)!) : null,
      hrAvg: d.hr ? Math.round(d.hr.sum / d.hr.n) : null,
      hrMin: d.hr ? Math.round(d.hr.min) : null,
      hrMax: d.hr ? Math.round(d.hr.max) : null,
      tempC: d.temp ? round(d.temp.sum / d.temp.n, 2) : null,
      respRate: d.resp ? round(d.resp.sum / d.resp.n, 1) : null,
      spo2Avg: d.spo2 ? round(d.spo2.sum / d.spo2.n, 1) : null,
      spo2Min: d.spo2 ? round(d.spo2.min, 1) : null,
      activeKcal: topSource(d.active) != null ? Math.round(topSource(d.active)!) : null,
      basalKcal: topSource(d.basal) != null ? Math.round(topSource(d.basal)!) : null,
      sleepMin: Math.round(Math.min(sleepMinutes(d.sleep), 16 * 60)),
      restingHr: d.rhr.length ? Math.round(avg(d.rhr)) : null,
      hrvSdnnMs: d.hrv.length ? round(avg(d.hrv), 1) : null,
      weightKg: d.weight ? round(d.weight.kg, 2) : null,
      fatPct: d.fat ? d.fat.pct : null,
      leanMassKg: d.lean ? d.lean.kg : null,
    }))
    .filter((d) => d.sleepMin > 0 || d.restingHr != null || d.hrvSdnnMs != null || d.weightKg != null || d.fatPct != null || d.leanMassKg != null || hasAppleSeries(d))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Entrenos ordenados por inicio (el más antiguo primero), sin repetidos exactos. */
export function appleWorkouts(st: AppleState): AppleWorkout[] {
  const seen = new Set<string>();
  return st.workouts
    .filter((w) => {
      const k = `${w.start}|${w.type}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => toMs(a.start) - toMs(b.start));
}

/** NC10 · ¿trae el día alguna serie (pasos, FC, temperatura, resp., SpO2, energía)? */
export const hasAppleSeries = (d: DayAgg) =>
  d.steps != null || d.hrAvg != null || d.tempC != null || d.respRate != null || d.spo2Avg != null || d.activeKcal != null || d.basalKcal != null;

/** NC10 · Muestras de glucosa para `POST /api/recovery/import/glucose` (valor con unidad explícita; sin repetidos exactos). */
export function appleGlucose(st: AppleState): AppleGlucose[] {
  const seen = new Set<string>();
  const out: AppleGlucose[] = [];
  for (const g of st.glucose) {
    const k = `${g.at}|${g.mgdl}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ at: g.at, value: `${g.mgdl} mg/dL` });
  }
  return out.sort((a, b) => toMs(a.at) - toMs(b.at));
}
