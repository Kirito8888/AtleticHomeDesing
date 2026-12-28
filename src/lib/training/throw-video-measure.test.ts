import { describe, expect, it } from "vitest";

import { cameraRange, type Clock, emptyMeasure, GRAVITY, hasValue, type Measure, measureResults, pointStep, type Results } from "./throw-video-measure";
import { measureSchema } from "./throw-video-measure-schema";

const W = 1920;
const H = 1080;
const RAD = Math.PI / 180;

/** Azar con semilla: las mismas trayectorias en cada pasada. */
function random(seed: number) {
  let a = seed;
  const uniform = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { uniform, normal: () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform()) };
}
type Opt = { fps?: number; fileFps?: number; every?: number; n?: number; angle?: number; speed?: number; noise?: number; tilt?: number; dir?: 1 | -1; scale?: boolean; attack?: number; ppm?: number; drift?: number; lateRelease?: boolean };

/** Lanzamiento sintético de ángulo y velocidad conocidos, marcado con ruido. `tilt` = cámara girada (la horizontal se marca). */
function synthetic(o: Opt, rnd = random(1)): { m: Measure; clock: Clock; angle: number } {
  const { fps = 240, fileFps = fps, every = 1, n = 12, angle = 35, speed = 25, noise = 0, tilt = 0, dir = 1, scale = true, attack = 5, ppm = 300, drift = 0, lateRelease = false } = o;
  const releaseS = 0.5;
  // la suelta de verdad cae en cualquier momento de ± medio fotograma
  const slip = lateRelease ? (rnd.uniform() - 0.5) / fps : 0;
  const [c, s] = [Math.cos(tilt * RAD), Math.sin(tilt * RAD)];
  const rel = (x: number, y: number) => ({ x: (960 + x * c + y * s + noise * rnd.normal()) / W, y: (540 + x * s - y * c + noise * rnd.normal()) / H });
  const [vx, vy] = [speed * Math.cos(angle * RAD) * ppm * dir, speed * Math.sin(angle * RAD) * ppm];
  const pos = (real: number) => {
    const t = real - slip;
    return [vx * t + drift * t, vy * t - (GRAVITY * ppm * t * t) / 2] as const;
  };
  const at = (i: number) => releaseS + (i * every) / fileFps;
  const m = emptyMeasure(W, H);
  m.points = Array.from({ length: n }, (_, k) => ({ t: at(k + 1), ...rel(...pos(((k + 1) * every) / fps)) }));
  const first = pos(every / fps);
  m.repeat = { t: at(1), of: "point", a: { x: m.points[0].x, y: m.points[0].y }, b: rel(...first) };
  m.horizon = { t: releaseS, a: rel(-800, -300), b: rel(800, -300) };
  if (scale) m.scale = { t: releaseS, lengthM: 2.65, a: rel(-400, -200), b: rel(-400 + 2.65 * ppm, -200) };
  const att = (angle + attack) * RAD;
  m.javelin = { t: releaseS, a: rel(-1.3 * ppm * Math.cos(att) * dir, -1.3 * ppm * Math.sin(att)), b: rel(1.3 * ppm * Math.cos(att) * dir, 1.3 * ppm * Math.sin(att)) };
  m.fixed = { a: { t: releaseS, ...rel(700, -350) }, b: { t: at(n), ...rel(700, -350) } };
  return { m, clock: { releaseS, scale: fileFps / fps, frameS: 1 / fps }, angle };
}
const run = (o: Opt, seed = 1) => {
  const { m, clock } = synthetic(o, random(seed));
  return measureResults(m, clock, true);
};
const val = (r: Results, k: "release" | "speed" | "attitude" | "attack") => {
  const o = r[k];
  if (!hasValue(o)) throw new Error(`${k}: ${o.missing}`);
  return o;
};
const missing = (r: Results, k: "release" | "speed" | "attitude" | "attack") => {
  const o = r[k];
  return hasValue(o) ? "" : o.missing.join(" | ");
};

describe("salida: trayectorias de ángulo y velocidad conocidos", () => {
  it.each([
    ["60 fps", { fps: 60, n: 6 }],
    ["240 fps", { fps: 240, n: 12, every: 2 }],
    ["240 fps que el iPhone convirtió a 30", { fps: 240, fileFps: 30, n: 12, every: 2 }],
    ["hacia la izquierda", { dir: -1 as const, every: 2 }],
    ["cámara girada con la horizontal marcada", { tilt: 7, every: 2 }],
    ["cámara girada y hacia la izquierda", { tilt: -9, dir: -1 as const, every: 2 }],
    ["lento y alto (la gravedad pesa)", { speed: 9, angle: 42, every: 3 }],
    ["hacia abajo", { angle: -6, every: 2 }],
  ])("sin ruido da el valor exacto: %s", (_, o) => {
    for (const scale of [true, false]) {
      const r = run({ ...o, scale });
      const angle = (o as Opt).angle ?? 35;
      expect(val(r, "release").value).toBeCloseTo(angle, 4);
      expect(val(r, "attitude").value).toBeCloseTo(angle + 5, 4);
      expect(val(r, "attack").value).toBeCloseTo(5, 4);
      if (scale) expect(val(r, "speed").value).toBeCloseTo((o as Opt).speed ?? 25, 4);
      expect(r.gravity).toBe(scale ? "known" : "fitted");
    }
  });

  // Con un margen del 95 % el valor real queda fuera 1 de cada 20 veces: se exige la proporción, no cada caso
  const CASES: Array<[string, Opt]> = [
    ["60 fps, 3 puntos, 2 px", { fps: 60, n: 3, noise: 2 }],
    ["60 fps, 6 puntos, 3 px", { fps: 60, n: 6, noise: 3 }],
    ["60 fps, 6 puntos, 2 px, sin escala", { fps: 60, n: 6, noise: 2, scale: false }],
    ["240 fps, 12 puntos, 2 px", { fps: 240, n: 12, noise: 2 }],
    ["240 fps, 3 puntos repartidos, 3 px", { fps: 240, n: 3, every: 8, noise: 3 }],
    ["240 fps, 12 puntos de 2 en 2, 3 px, sin escala", { fps: 240, n: 12, every: 2, noise: 3, scale: false }],
    ["240 fps, 24 puntos, 1 px, a la izquierda y girada", { fps: 240, n: 24, noise: 1, dir: -1, tilt: 4 }],
    ["240 fps, lento, 10 puntos de 2 en 2, 2 px", { fps: 240, n: 10, every: 2, noise: 2, speed: 12, angle: 40 }],
  ];
  it.each(CASES)("con ruido, el valor real cae dentro del margen: %s", (_, o) => {
    const rnd = random(20261228);
    const hit = { release: 0, speed: 0, attitude: 0, attack: 0 };
    const seen = { release: 0, speed: 0, attitude: 0, attack: 0 };
    const real = { release: o.angle ?? 35, speed: o.speed ?? 25, attitude: (o.angle ?? 35) + 5, attack: 5 };
    for (let i = 0; i < 600; i++) {
      const { m, clock } = synthetic({ ...o, lateRelease: true }, rnd);
      const r = measureResults(m, clock, true);
      for (const k of ["release", "speed", "attitude", "attack"] as const) {
        const v = r[k];
        if (!hasValue(v)) continue;
        seen[k]++;
        if (Math.abs(v.value - real[k]) <= v.margin) hit[k]++;
      }
    }
    for (const k of ["release", "speed", "attitude", "attack"] as const) {
      if (k === "speed" && o.scale === false) expect(seen[k]).toBe(0);
      else {
        expect(seen[k], `${k}: casos con número`).toBeGreaterThan(120);
        expect(hit[k] / seen[k], k).toBeGreaterThanOrEqual(0.93);
      }
    }
  });

  it("el margen baja con más tiempo cubierto y sube sin escala; con los puntos juntos no hay número", () => {
    const mean = (o: Opt) => Array.from({ length: 40 }, (_, i) => run({ noise: 2, ...o }, i + 1).release).flatMap((r) => (hasValue(r) ? [r.margin] : [])).reduce((s, x, _i, a) => s + x / a.length, 0);
    expect(mean({ n: 24 })).toBeLessThan(mean({ n: 12 }));
    expect(mean({ n: 12, every: 2, scale: false })).toBeGreaterThan(mean({ n: 12, every: 2 }));
    const close = run({ n: 3, noise: 3, scale: false }, 4);
    expect(missing(close, "release")).toMatch(/más separados en el tiempo/);
    expect(missing(close, "speed")).toMatch(/escala/);
  });

  it("puntos que no siguen una parábola: el margen sube, nunca baja de 1 px", () => {
    const good = synthetic({ every: 2 });
    expect(measureResults(good.m, good.clock, true).sigmaPx).toBe(1);
    const before = val(measureResults(good.m, good.clock, true), "release").margin;
    good.m.points = good.m.points.map((p, i) => ({ ...p, y: p.y + (i % 2 ? 8 : -8) / H }));
    expect(val(measureResults(good.m, good.clock, true), "release").margin).toBeGreaterThan(before * 4);
  });
});

describe("falta un dato = se dice cuál, nunca un número", () => {
  const base = () => synthetic({ every: 2 });
  it("sin escala no hay velocidad, pero sí ángulo", () => {
    const { m, clock } = base();
    m.scale = null;
    const r = measureResults(m, clock, true);
    expect(missing(r, "speed")).toMatch(/escala/);
    expect(hasValue(r.release)).toBe(true);
  });
  it("sin horizontal no hay ningún ángulo respecto al suelo", () => {
    const { m, clock } = base();
    m.horizon = null;
    m.shapes = [{ kind: "line", t: 0.5, pts: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] }];
    const r = measureResults(m, clock, true);
    for (const k of ["release", "speed", "attitude", "attack"] as const) expect(missing(r, k)).toMatch(/horizontal/);
    expect(r.shapes[0]).toEqual({ missing: ["la horizontal"] });
  });
  it("sin suelta, sin repetir, sin punto fijo o con dos puntos", () => {
    const { m, clock } = base();
    expect(missing(measureResults(m, null, true), "release")).toMatch(/suelta y los fps/);
    expect(missing(measureResults({ ...m, repeat: null }, clock, true), "release")).toMatch(/repetir el primer punto/);
    expect(missing(measureResults({ ...m, repeat: { ...m.repeat!, of: "shape" } }, clock, true), "release")).toMatch(/repetir el primer punto/);
    expect(missing(measureResults({ ...m, fixed: null }, clock, true), "release")).toMatch(/punto fijo/);
    expect(missing(measureResults({ ...m, points: m.points.slice(0, 2) }, clock, true), "release")).toMatch(/1 punto más/);
    for (const k of ["release", "speed", "attitude", "attack"] as const) expect(missing(measureResults(emptyMeasure(W, H), null, true), k)).not.toBe("");
  });
  it("si la cámara se mueve no hay resultado, y un punto fijo que no cubre los fotogramas no vale", () => {
    const { m, clock } = base();
    const pan = { ...m, fixed: { a: m.fixed!.a, b: { ...m.fixed!.b, x: m.fixed!.b.x + 40 / W } } };
    const r = measureResults(pan, clock, true);
    expect(r.camera!.moved).toBeCloseTo(40, 4);
    for (const k of ["release", "speed", "attitude", "attack"] as const) expect(missing(r, k)).toMatch(/cámara quieta/);
    expect(missing(measureResults({ ...m, fixed: { ...m.fixed!, b: { ...m.fixed!.b, t: m.points[3].t } } }, clock, true), "release")).toMatch(/no cubre/);
  });
  it("si la horizontal está lejos de la suelta y la cámara se movió, pide repetirla ahí; si no, el punto fijo", () => {
    const { m, clock } = base();
    const moved = { a: { ...m.fixed!.a, t: 0.1 }, b: { ...m.fixed!.b, x: m.fixed!.b.x + 40 / W } };
    expect(missing(measureResults({ ...m, horizon: { ...m.horizon!, t: 0.1 }, fixed: moved }, clock, true), "release")).toMatch(/horizontal y la escala en el fotograma de la suelta/);
    expect(missing(measureResults({ ...m, fixed: moved }, clock, true), "release")).toMatch(/^repetir el punto fijo/);
  });
  it("al cambiar la suelta, los puntos anteriores dejan de contar y punta y cola hay que repetirlas", () => {
    const { m, clock } = base();
    const r = measureResults(m, { ...clock, releaseS: m.points[4].t }, true);
    expect([r.used, r.ignored]).toEqual([7, 5]);
    expect(missing(r, "attitude")).toMatch(/fotograma de la suelta/);
  });
  it("horizontal o escala diminutas no dan número", () => {
    const { m, clock } = base();
    const tiny = { t: 0.5, a: { x: 0.5, y: 0.5 }, b: { x: 0.5 + 3 / W, y: 0.5 } };
    expect(missing(measureResults({ ...m, horizon: tiny }, clock, true), "release")).toMatch(/demasiado corta/);
    const r = measureResults({ ...m, scale: { ...tiny, lengthM: 1 } }, clock, true);
    expect(missing(r, "speed")).toMatch(/demasiado corta/);
    expect(hasValue(r.release)).toBe(true);
  });
  it("punta y cola solo cuentan en jabalina", () => {
    const { m, clock } = base();
    expect(hasValue(measureResults(m, clock, false).attitude)).toBe(false);
  });
});

describe("dibujos", () => {
  const p = (x: number, y: number) => ({ x: x / W, y: y / H });
  const repeat: Measure["repeat"] = { t: 0, of: "shape", a: p(100, 100), b: p(102, 100) };
  it("ángulo de tres puntos con la proporción del vídeo (no la de 0–1) y su margen", () => {
    const m: Measure = { ...emptyMeasure(W, H), repeat, shapes: [{ kind: "angle", t: 0, pts: [p(500, 300), p(300, 300), p(500, 500)] }, { kind: "angle", t: 0, pts: [p(500, 299), p(300, 300), p(100, 299)] }] };
    const [a, b] = measureResults(m, null, false).shapes;
    expect(a).toMatchObject({ value: expect.closeTo(45, 6), margin: expect.any(Number) });
    expect(hasValue(a) && a.margin > 1 && a.margin < 5).toBe(true);
    expect(b).toMatchObject({ value: expect.closeTo(179.43, 1) });
    expect(measureResults({ ...m, repeat: null }, null, false).shapes[0]).toEqual({ missing: [expect.stringMatching(/precisión/)] });
  });
  it("línea: inclinación respecto a la horizontal marcada, en cualquier sentido", () => {
    const horizon = { t: 0, a: p(100, 900), b: p(1700, 900) };
    const line = (a: ReturnType<typeof p>, b: ReturnType<typeof p>) => measureResults({ ...emptyMeasure(W, H), repeat, horizon, shapes: [{ kind: "line", t: 0, pts: [a, b] }] }, null, false).shapes[0];
    expect(line(p(300, 700), p(700, 300))).toMatchObject({ value: expect.closeTo(45, 6) });
    expect(line(p(700, 300), p(300, 700))).toMatchObject({ value: expect.closeTo(45, 6) });
    expect(line(p(300, 300), p(700, 700))).toMatchObject({ value: expect.closeTo(-45, 6) });
  });
});

describe("esquema y ayudas", () => {
  it("guarda y lee lo mismo; rechaza fuera de 0–1, resultados colados, puntos repetidos y excesos", () => {
    const { m } = synthetic({ noise: 0 });
    expect(measureSchema.parse(JSON.parse(JSON.stringify(m)))).toEqual(m);
    for (const bad of [
      { ...m, angle: 35 },
      { ...m, horizon: { ...m.horizon!, a: { x: 1.2, y: 0 } } },
      { ...m, points: [m.points[0], m.points[0]] },
      { ...m, points: Array.from({ length: 121 }, (_, i) => ({ t: i, x: 0, y: 0 })) },
      { ...m, shapes: [{ kind: "angle", t: 0, pts: [{ x: 0, y: 0 }] }] },
      { ...m, scale: { ...m.scale!, lengthM: 0 } },
      { ...m, v: 2 },
    ])
      expect(measureSchema.safeParse(bad).success).toBe(false);
  });
  it("salto recomendado y fotogramas que debe cubrir el punto fijo", () => {
    expect([pointStep(1 / 240), pointStep(1 / 60), pointStep(1 / 120)]).toEqual([2, 1, 1]);
    const { m, clock } = synthetic({ n: 5 });
    expect(cameraRange(m, clock)).toEqual([0.5, m.points[4].t]);
    expect(cameraRange(emptyMeasure(W, H), clock)).toBeNull();
  });
});
