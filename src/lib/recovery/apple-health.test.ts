import { describe, expect, it } from "vitest";

import { workoutSchema } from "@/lib/apple-fitness/payload";
import { mapActivity } from "@/lib/apple-fitness/normalize";

import { activityName, appleDays, appleWorkouts, feedApple, newAppleState } from "./apple-health";
import { healthImportSchema } from "./health-sync";

const xml = `<?xml version="1.0"?><HealthData>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-10-07 23:30:00 +0200" endDate="2026-10-08 03:30:00 +0200" value="HKCategoryValueSleepAnalysisAsleepCore"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-10-08 03:30:00 +0200" endDate="2026-10-08 07:00:00 +0200" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-10-07 23:00:00 +0200" endDate="2026-10-08 07:10:00 +0200" value="HKCategoryValueSleepAnalysisInBed"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="2026-10-08 08:00:00 +0200" endDate="2026-10-08 08:00:00 +0200" value="52"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="2026-10-08 20:00:00 +0200" endDate="2026-10-08 20:00:00 +0200" value="55"/>
<Record type="HKQuantityTypeIdentifierStepCount" startDate="2026-10-08 08:00:00 +0200" endDate="2026-10-08 09:00:00 +0200" value="900"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" startDate="2026-01-01 08:00:00 +0200" endDate="2026-01-01 08:00:00 +0200" value="60"/>
</HealthData>`;

function parse(text: string, from: string | null = "2026-06-01", step = 37) {
  const st = newAppleState();
  for (let i = 0; i < text.length; i += step) feedApple(st, text.slice(i, i + step), from);
  return st;
}

describe("Apple Health · días", () => {
  it("suma solo las fases de sueño y promedia la FC en reposo, aunque el XML llegue troceado", () => {
    expect(appleDays(parse(xml))).toEqual([{ date: "2026-10-08", sleepMin: 450, restingHr: 54, hrvSdnnMs: null, weightKg: null, fatPct: null, leanMassKg: null }]);
  });

  it("no cuenta dos veces el sueño solapado (reloj + iPhone)", () => {
    const t = `<HealthData>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-10-07 23:00:00 +0200" endDate="2026-10-08 07:00:00 +0200" value="HKCategoryValueSleepAnalysisAsleepUnspecified"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-10-07 23:30:00 +0200" endDate="2026-10-08 06:30:00 +0200" value="HKCategoryValueSleepAnalysisAsleep"/>
</HealthData>`;
    expect(appleDays(parse(t))[0].sleepMin).toBe(480);
  });

  it("lee VFC SDNN (media del día) y peso (última muestra; libras → kg)", () => {
    const t = `<HealthData>
<Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" unit="ms" startDate="2026-10-08 03:00:00 +0200" endDate="2026-10-08 03:00:00 +0200" value="40"/>
<Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" unit="ms" startDate="2026-10-08 05:00:00 +0200" endDate="2026-10-08 05:00:00 +0200" value="50"/>
<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-10-08 07:00:00 +0200" endDate="2026-10-08 07:00:00 +0200" value="62.4"/>
<Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-10-09 07:00:00 +0200" endDate="2026-10-09 07:00:00 +0200" value="137.6"/>
<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-10-10 07:00:00 +0200" endDate="2026-10-10 07:00:00 +0200" value="5"/>
</HealthData>`;
    expect(appleDays(parse(t))).toEqual([
      { date: "2026-10-08", sleepMin: 0, restingHr: null, hrvSdnnMs: 45, weightKg: 62.4, fatPct: null, leanMassKg: null },
      { date: "2026-10-09", sleepMin: 0, restingHr: null, hrvSdnnMs: null, weightKg: 62.41, fatPct: null, leanMassKg: null },
    ]);
  });

  it("respeta el filtro «desde» y los días salen listos para el servidor", () => {
    const st = parse(xml, "2026-10-09");
    expect(appleDays(st)).toEqual([]);
    const ok = healthImportSchema.parse({ days: appleDays(parse(xml)).map((d) => ({ date: d.date, sleepMin: d.sleepMin, restingHr: d.restingHr })) });
    expect(ok).toMatchObject([{ date: "2026-10-08", sleepHours: 7.5, restingHr: 54 }]);
  });
});

const WATCH_NEW = `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="45.5" durationUnit="min" sourceName="Watch" startDate="2026-10-08 08:30:00 +0200" endDate="2026-10-08 09:15:30 +0200">
 <MetadataEntry key="HKIndoorWorkout" value="0"/>
 <WorkoutEvent type="HKWorkoutEventTypePause" date="2026-10-08 08:50:00 +0200"/>
 <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-10-08 08:30:00 +0200" endDate="2026-10-08 09:15:30 +0200" sum="7.2" unit="km"/>
 <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-10-08 08:30:00 +0200" endDate="2026-10-08 09:15:30 +0200" sum="2008" unit="kJ"/>
 <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="2026-10-08 08:30:00 +0200" endDate="2026-10-08 09:15:30 +0200" average="148.4" minimum="90" maximum="171" unit="count/min"/>
</Workout>`;
const WATCH_OLD = `<Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="3000" durationUnit="s" totalDistance="0" totalDistanceUnit="km" totalEnergyBurned="320" totalEnergyBurnedUnit="kcal" startDate="2026-10-09 18:00:00 +0200" endDate="2026-10-09 18:50:00 +0200"/>`;
const MILES = `<Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="1" durationUnit="h" totalDistance="10" totalDistanceUnit="mi" startDate="2026-10-10 10:00:00 +0200" endDate="2026-10-10 11:00:00 +0200"></Workout>`;
const doc = (...ws: string[]) => `<?xml version="1.0"?><HealthData>\n<Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2026-10-08 08:00:00 +0200" endDate="2026-10-08 08:00:00 +0200" value="52"/>\n${ws.join("\n")}\n<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-10-11 07:00:00 +0200" endDate="2026-10-11 07:00:00 +0200" value="62"/></HealthData>`;

describe("Apple Fitness · entrenos del export.xml", () => {
  it("lee un entreno con WorkoutStatistics (iOS 16+): distancia, kJ → kcal y FC", () => {
    const [w] = appleWorkouts(parse(doc(WATCH_NEW)));
    expect(w).toMatchObject({ type: "Correr", start: "2026-10-08 08:30:00 +0200", end: "2026-10-08 09:15:30 +0200", durationMin: 45.5, distanceM: 7200, kcal: 480, hrAvg: 148, hrMax: 171 });
  });

  it("lee el formato antiguo (totales en el propio <Workout>, autocerrado), y horas o millas", () => {
    const ws = appleWorkouts(parse(doc(WATCH_OLD, MILES)));
    expect(ws).toHaveLength(2);
    expect(ws[0]).toMatchObject({ type: "Fuerza", durationMin: 50, kcal: 320 });
    expect(ws[0].distanceM).toBeUndefined();
    expect(ws[1]).toMatchObject({ type: "Ciclismo", durationMin: 60, distanceM: 16093 });
  });

  it("da igual dónde se corte el fichero (también a mitad de un <Workout>)", () => {
    const text = doc(WATCH_NEW, WATCH_OLD, MILES);
    const whole = appleWorkouts(parse(text, "2026-06-01", text.length));
    for (const step of [1, 7, 53, 211, 500]) {
      const st = parse(text, "2026-06-01", step);
      expect(appleWorkouts(st)).toEqual(whole);
      expect(appleDays(st)).toEqual(appleDays(parse(text, "2026-06-01", text.length)));
    }
    expect(whole).toHaveLength(3);
    expect(appleDays(parse(text))).toEqual([
      { date: "2026-10-08", sleepMin: 0, restingHr: 52, hrvSdnnMs: null, weightKg: null, fatPct: null, leanMassKg: null },
      { date: "2026-10-11", sleepMin: 0, restingHr: null, hrvSdnnMs: null, weightKg: 62, fatPct: null, leanMassKg: null },
    ]);
  });

  it("filtra por «desde», omite los entrenos sin fechas o de menos de 1 min y no repite", () => {
    const bad = `<Workout workoutActivityType="HKWorkoutActivityTypeYoga" startDate="nada" endDate="nada"/>`;
    const short = `<Workout workoutActivityType="HKWorkoutActivityTypeYoga" startDate="2026-10-12 10:00:00 +0200" endDate="2026-10-12 10:00:30 +0200"/>`;
    const st = parse(doc(WATCH_NEW, WATCH_NEW, bad, short), "2026-10-01");
    expect(appleWorkouts(st)).toHaveLength(1);
    expect(st.skipped).toBe(2);
    expect(appleWorkouts(parse(doc(WATCH_NEW), "2026-10-09"))).toEqual([]);
  });

  it("lo que sale lo acepta tal cual el esquema del servidor y cae en la modalidad correcta", () => {
    const ws = appleWorkouts(parse(doc(WATCH_NEW, WATCH_OLD, MILES)));
    for (const w of ws) expect(() => workoutSchema.parse(w)).not.toThrow();
    expect(ws.map((w) => mapActivity(w.type))).toEqual([
      { modality: "RUN", sessionType: "TRACK" },
      { modality: "OTHER", sessionType: "STRENGTH" },
      { modality: "CYCLE", sessionType: "TRACK" },
    ]);
  });

  it("nombra los tipos desconocidos en inglés legible, sin romper", () => {
    expect(activityName("HKWorkoutActivityTypeCrossCountrySkiing")).toBe("Cross Country Skiing");
    expect(activityName("HKWorkoutActivityTypeOther")).toBe("Otro");
    expect(activityName(null)).toBe("Otro");
    const st = parse(`<HealthData><Workout workoutActivityType="HKWorkoutActivityTypeYoga" startDate="2026-10-12 10:00:00 +0200" endDate="2026-10-12 10:40:00 +0200"/></HealthData>`);
    expect(() => workoutSchema.parse(appleWorkouts(st)[0])).not.toThrow();
  });
});

describe("Apple Health · báscula (NC10a)", () => {
  const rec = (type: string, value: string, unit: string, end: string) => `<Record type="${type}" unit="${unit}" startDate="${end}" endDate="${end}" value="${value}"/>`;
  const fat = (v: string, end: string) => rec("HKQuantityTypeIdentifierBodyFatPercentage", v, "%", end);
  const lean = (v: string, unit: string, end: string) => rec("HKQuantityTypeIdentifierLeanBodyMass", v, unit, end);

  it("grasa como fracción (0.183) → 18,3 %; ya en % se respeta", () => {
    const d = appleDays(parse(`<HealthData>${fat("0.183", "2026-10-08 07:00:00 +0200")}${fat("21.5", "2026-10-09 07:00:00 +0200")}</HealthData>`));
    expect(d.map((x) => x.fatPct)).toEqual([18.3, 21.5]);
  });
  it("masa magra: lb → kg y kg tal cual", () => {
    const d = appleDays(parse(`<HealthData>${lean("132.3", "lb", "2026-10-08 07:00:00 +0200")}${lean("60.2", "kg", "2026-10-09 07:00:00 +0200")}</HealthData>`));
    expect(d[0].leanMassKg).toBeCloseTo(60.01, 1);
    expect(d[1].leanMassKg).toBe(60.2);
  });
  it("fuera de rango se descarta y se cuenta (grasa < 3 o > 70 %, masa magra < 20 o > 150 kg)", () => {
    const st = parse(`<HealthData>${fat("0.01", "2026-10-08 07:00:00 +0200")}${fat("85", "2026-10-08 08:00:00 +0200")}${lean("12", "kg", "2026-10-08 09:00:00 +0200")}${lean("400", "kg", "2026-10-08 10:00:00 +0200")}</HealthData>`);
    expect(appleDays(st)).toEqual([]);
    expect(st.discarded).toBe(4);
  });
  it("el último valor del día gana", () => {
    const d = appleDays(parse(`<HealthData>${fat("0.20", "2026-10-08 20:00:00 +0200")}${fat("0.18", "2026-10-08 07:00:00 +0200")}</HealthData>`));
    expect(d[0].fatPct).toBe(20);
  });
  it("el Atajo: «18,3 %» y 0.183 dan 18,3; fuera de rango se descarta sin rechazar el día", () => {
    const ok = healthImportSchema.parse({ days: [{ date: "2026-10-08", fatPct: "18,3 %", leanMassKg: "132 lb", weightKg: 70 }] });
    expect(ok[0]).toMatchObject({ bodyFatPct: 18.3, bodyWeightKg: 70 });
    expect(ok[0].leanMassKg).toBeCloseTo(59.87, 1);
    const frac = healthImportSchema.parse({ days: [{ date: "2026-10-08", fatPct: 0.183 }] });
    expect(frac[0].bodyFatPct).toBe(18.3);
    const bad = healthImportSchema.parse({ days: [{ date: "2026-10-08", fatPct: 90, weightKg: 70 }] });
    expect(bad[0]).toMatchObject({ bodyFatPct: null, bodyWeightKg: 70 });
  });
});
