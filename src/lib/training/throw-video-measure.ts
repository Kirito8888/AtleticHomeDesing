/**
 * v3.18 V3 · Líneas, ángulos y salida del implemento sobre un vídeo. Puro y sin `zod` (lo importa un componente de cliente;
 * el esquema está en `throw-video-measure-schema.ts`). Solo se guardan las marcas, en coordenadas relativas al vídeo (0–1):
 * los resultados se recalculan siempre. Ningún resultado sale sin su margen: si falta un dato, se dice cuál.
 */
export type Pt = { x: number; y: number };
/** `t` = segundo del fichero del fotograma marcado. */
export type TimedPt = Pt & { t: number };
export type Segment = { t: number; a: Pt; b: Pt };
export type Shape = { kind: "line" | "angle"; t: number; pts: Pt[] };
export type Measure = {
  v: 1;
  /** Píxeles del vídeo: dan la proporción y el mínimo de precisión (1 px). */
  w: number;
  h: number;
  shapes: Shape[];
  /** De `a` a `b`, algo horizontal de verdad. */
  horizon: Segment | null;
  scale: (Segment & { lengthM: number }) | null;
  points: TimedPt[];
  /** La misma marca hecha dos veces: de ahí sale la precisión. La salida exige que sea del implemento. */
  repeat: (Segment & { of: "point" | "shape" }) | null;
  /** Un punto quieto del fondo en el primer y el último fotograma usados: si se mueve, se movió la cámara. */
  fixed: { a: TimedPt; b: TimedPt } | null;
  /** a = cola, b = punta. */
  javelin: Segment | null;
};

export const MAX_SHAPES = 40;
export const MAX_POINTS = 120;
export const MIN_POINTS = 3;
/** Con un margen mayor el número no dice nada: no se enseña. */
export const MAX_ANGLE_MARGIN = 10;
export const GRAVITY = 9.81;
const EPS = 5e-4;

export const emptyMeasure = (w: number, h: number): Measure => ({ v: 1, w, h, shapes: [], horizon: null, scale: null, points: [], repeat: null, fixed: null, javelin: null });

export type Value = { value: number; margin: number };
export type Outcome = Value | { missing: string[] };
export const hasValue = (o: Outcome): o is Value => "value" in o;

/** `scale` = segundos reales por segundo de fichero (`throw-video-sync.ts`); `frameS` = lo que dura un fotograma, en real. */
export type Clock = { releaseS: number; scale: number; frameS: number };

export type Results = {
  release: Outcome;
  speed: Outcome;
  attitude: Outcome;
  attack: Outcome;
  shapes: Outcome[];
  /** Precisión al marcar, en píxeles del vídeo (desviación típica por eje). */
  sigmaPx: number | null;
  /** Puntos que cuentan, los que quedan antes de la suelta y el tiempo real que cubren. */
  used: number;
  ignored: number;
  spanMs: number;
  gravity: "known" | "fitted";
  /** Lo que se movió el punto fijo y lo que se admite, en píxeles. */
  camera: { moved: number; limit: number } | null;
};

/** t de Student al 95 % (dos colas); entre dos filas vale la de menos grados de libertad, que da más margen. */
const T95: Array<[number, number]> = [[1, 12.706], [2, 4.303], [3, 3.182], [4, 2.776], [5, 2.571], [6, 2.447], [7, 2.365], [8, 2.306], [9, 2.262], [10, 2.228], [12, 2.179], [15, 2.131], [20, 2.086], [30, 2.042], [60, 2]];
const t95 = (df: number) => T95.findLast(([d]) => d <= df)![1];

const deg = (rad: number) => (rad * 180) / Math.PI;
/** Diferencia de ángulos sin salto en ±180°. */
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

type Vec = [number, number];
const len = (a: Vec, b: Vec) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Mínimos cuadrados de un polinomio de grado 1 o 2: coeficientes y suma de residuos al cuadrado. */
function polyfit(ts: number[], ys: number[], degree: 1 | 2): { c: number[]; ss: number } {
  const unit = Math.max(...ts.map(Math.abs)) || 1; // tiempos en torno a 1: el sistema no pierde precisión
  const n = degree + 1;
  const m = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => ts.reduce((s, t) => s + (t / unit) ** (i + j), 0)), ts.reduce((s, t, k) => s + ys[k] * (t / unit) ** i, 0)]);
  for (let i = 0; i < n; i++) {
    const p = m.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(m[best][i]) ? k + i : best), i);
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      m[r] = m[r].map((x, k) => x - f * m[i][k]);
    }
  }
  const c = m.map((row, i) => row[n] / row[i] / unit ** i);
  const ss = ts.reduce((s, t, k) => s + (ys[k] - c.reduce((y, ci, i) => y + ci * t ** i, 0)) ** 2, 0);
  return { c, ss };
}

/** Ejes del suelo: `along` sigue la horizontal marcada (hacia la derecha) y `up` es su perpendicular hacia arriba. */
function axes(a: Vec, b: Vec) {
  const l = len(a, b) * (b[0] < a[0] ? -1 : 1);
  const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return { along: (p: Vec) => p[0] * ux + p[1] * uy, up: (p: Vec) => p[0] * uy - p[1] * ux };
}

/** Trayectoria: horizontal a velocidad constante; vertical con la gravedad conocida (`g` en px/s²) o ajustada (null). */
function trajectory(ts: number[], pts: Vec[], ax: ReturnType<typeof axes>, g: number | null, at: number) {
  const x = polyfit(ts, pts.map(ax.along), 1);
  const ys = pts.map(ax.up);
  const y = g === null ? polyfit(ts, ys, 2) : polyfit(ts, ys.map((v, i) => v + (g * ts[i] ** 2) / 2), 1);
  return { vx: x.c[1], vy: g === null ? y.c[1] + 2 * y.c[2] * at : y.c[1] - g * at, ss: x.ss + y.ss };
}

/** Margen al 95 %: cuánto cambia `f` con cada marca, por el error de esa marca, sumado en cuadratura. */
function margin(f: (q: number[]) => number, q: number[], sd: number[], t: number, angular = true): number {
  let sum = 0;
  for (let i = 0; i < q.length; i++) {
    if (!sd[i]) continue;
    const step = sd[i] * 1e-3;
    const move = (d: number) => f(q.map((v, k) => (k === i ? v + d : v)));
    const diff = move(step) - move(-step);
    sum += ((angular ? wrap(diff) : diff) / 2e-3) ** 2;
  }
  return t * Math.sqrt(sum);
}

const guard = (value: number, m: number): Outcome =>
  Number.isFinite(value) && m <= MAX_ANGLE_MARGIN ? { value, margin: m } : { missing: [`precisión: el margen pasaría de ±${MAX_ANGLE_MARGIN}°, así que no hay número`] };

const NEED_HORIZON = "la horizontal";
const NEED_REPEAT = "repetir una marca, para saber tu precisión";

export function measureResults(m: Measure, clock: Clock | null, isJavelin: boolean): Results {
  const px = (p: Pt): Vec => [p.x * m.w, p.y * m.h];
  const flat = (...ps: Pt[]) => ps.flatMap(px);
  const real = (t: number) => (t - clock!.releaseS) * clock!.scale;
  const after = clock ? m.points.filter((p) => real(p.t) > EPS * clock.scale).sort((a, b) => a.t - b.t) : [];
  const ts = after.map((p) => real(p.t));
  const n = after.length;

  // 1) Precisión: la marca repetida (2 grados de libertad) y lo que los puntos se separan de la curva. Nunca menos de 1 px
  const rep = m.repeat ? len(px(m.repeat.a), px(m.repeat.b)) ** 2 / 2 : null;
  const repSigma = rep === null ? null : Math.max(1, Math.sqrt(rep / 2));
  // Un tramo más corto que el error de sus extremos no da dirección ni escala
  const usable = (s: Segment | null) => s && len(px(s.a), px(s.b)) > 6 * (repSigma ?? 1) ? s : null;
  const [horizon, scale, javelin] = [usable(m.horizon), usable(m.scale) as Measure["scale"], isJavelin ? usable(m.javelin) : null];
  const short = (s: Segment | null, what: string) => (s ? `${what} más larga: la marcada es demasiado corta para tu precisión` : what);

  // Vector con todas las marcas: puntos, horizontal, escala, cola y punta, e instante de la suelta
  const q = [...flat(...after), ...(horizon ? flat(horizon.a, horizon.b) : [0, 0, 1, 0]), ...(scale ? flat(scale.a, scale.b) : [0, 0, 1, 0]), ...(javelin ? flat(javelin.a, javelin.b) : [0, 0, 1, 0]), 0];
  const at = (v: number[], i: number): Vec => [v[2 * i], v[2 * i + 1]];
  const ppm = (v: number[]) => (scale ? len(at(v, n + 2), at(v, n + 3)) / scale.lengthM : null);
  const solve = (v: number[]) => {
    const ax = axes(at(v, n), at(v, n + 1));
    const k = ppm(v);
    return { ...trajectory(ts, after.map((_, i) => at(v, i)), ax, k === null ? null : GRAVITY * k, v[v.length - 1]), ax, k };
  };

  const base = clock && horizon && n >= MIN_POINTS ? solve(q) : null;
  const residualDf = 2 * n - (scale ? 4 : 5);
  const pooled = base && rep !== null ? Math.sqrt((rep + base.ss) / (2 + residualDf)) : 0;
  const sigma = repSigma === null ? null : Math.max(repSigma, pooled);
  const t = t95(base ? 2 + residualDf : 2);
  const sdPx = (count: number, on: boolean) => Array<number>(count).fill(on ? (sigma ?? 0) : 0);
  // La suelta está en algún momento de ± medio fotograma (uniforme)
  const sd = [...sdPx(2 * n, true), ...sdPx(4, Boolean(horizon)), ...sdPx(4, Boolean(scale)), ...sdPx(4, Boolean(javelin)), clock ? clock.frameS / 2 / Math.sqrt(3) : 0];

  // 2) Cámara quieta entre el primer y el último fotograma con marcas
  const moved = m.fixed ? len(px(m.fixed.a), px(m.fixed.b)) : null;
  const camera = moved === null || sigma === null ? null : { moved, limit: 3 * Math.SQRT2 * sigma };
  const cameraMoved = camera !== null && camera.moved > camera.limit;
  // La horizontal o la escala marcadas lejos de la suelta alargan el tramo en el que la cámara tiene que estar quieta
  const far = clock && [m.horizon, m.scale].some((x) => x && (real(x.t) < -1.5 * clock.frameS || (n > 0 && real(x.t) > ts[n - 1] + clock.frameS / 2)));
  const still = far
    ? "repetir la horizontal y la escala en el fotograma de la suelta y, después, el punto fijo: la cámara se movió entre esas marcas"
    : "repetir el punto fijo en una esquina nítida: se ha movido. Si vuelve a pasar, hace falta un vídeo con la cámara quieta";
  const range = cameraRange(m, clock);
  const covered = m.fixed && range && m.fixed.a.t <= range[0] + EPS && m.fixed.b.t >= range[1] - EPS;

  const missing: string[] = [];
  if (!clock) missing.push("marcar la suelta y los fps de grabación");
  if (!horizon) missing.push(short(m.horizon, NEED_HORIZON));
  if (clock && n < MIN_POINTS) missing.push(n ? `${MIN_POINTS - n} ${MIN_POINTS - n === 1 ? "punto" : "puntos"} más del implemento después de la suelta` : `al menos ${MIN_POINTS} puntos del implemento después de la suelta`);
  if (m.repeat?.of !== "point") missing.push("repetir el primer punto del implemento, para saber tu precisión");
  if (!m.fixed) missing.push("el punto fijo del fondo, para saber si la cámara se movió");
  else if (range && !covered) missing.push("volver a marcar el punto fijo: no cubre todos los fotogramas marcados");
  if (cameraMoved) missing.push(still);

  // 3) Salida y velocidad
  const dir = base ? Math.sign(base.vx) || 1 : 0;
  const releaseOf = (v: number[]) => {
    const s = solve(v);
    return deg(Math.atan2(s.vy, s.vx * dir));
  };
  let release: Outcome = { missing };
  if (base && !missing.length) {
    release = guard(releaseOf(q), margin(releaseOf, q, sd, t));
    if (!hasValue(release)) release = { missing: ["puntos más separados en el tiempo: con los marcados, el margen pasaría de ±10°"] };
  }
  const speedOf = (v: number[]) => {
    const s = solve(v);
    return Math.hypot(s.vx, s.vy) / s.k!;
  };
  const speed: Outcome = !scale
    ? { missing: [short(m.scale, "la escala (una longitud real conocida)"), ...(hasValue(release) ? [] : release.missing)] }
    : hasValue(release)
      ? { value: speedOf(q), margin: margin(speedOf, q, sd, t, false) }
      : release;

  // 4) Jabalina: actitud (cola → punta) y ataque. La horizontal se anula en el ataque: el margen lo tiene en cuenta
  const facing = dir || (javelin && javelin.b.x < javelin.a.x ? -1 : 1);
  const attitudeOf = (v: number[]) => {
    const ax = axes(at(v, n), at(v, n + 1));
    const [tail, tip] = [at(v, n + 4), at(v, n + 5)];
    return deg(Math.atan2(ax.up(tip) - ax.up(tail), (ax.along(tip) - ax.along(tail)) * facing));
  };
  const noAttitude: string[] = [];
  if (!javelin) noAttitude.push(short(m.javelin, "la punta y la cola en la suelta"));
  if (!clock) noAttitude.push("marcar la suelta y los fps de grabación");
  else if (javelin && Math.abs(real(javelin.t)) > clock.frameS / 2) noAttitude.push("volver a marcar punta y cola: no están en el fotograma de la suelta");
  if (!horizon) noAttitude.push(short(m.horizon, NEED_HORIZON));
  if (sigma === null) noAttitude.push(NEED_REPEAT);
  if (cameraMoved) noAttitude.push(still);
  const attitude: Outcome = noAttitude.length ? { missing: noAttitude } : guard(attitudeOf(q), margin(attitudeOf, q, sd, t));
  const attackOf = (v: number[]) => wrap(attitudeOf(v) - releaseOf(v));
  const attack: Outcome = hasValue(attitude) && hasValue(release) ? guard(attackOf(q), margin(attackOf, q, sd, t)) : { missing: [...new Set([...(hasValue(attitude) ? [] : attitude.missing), ...(hasValue(release) ? [] : release.missing)])] };

  // 5) Dibujos: ángulo entre los dos lados; la línea, respecto a la horizontal si está marcada
  const shapes = m.shapes.map((s): Outcome => {
    const line = s.kind === "line";
    const need = [...(line && !horizon ? [short(m.horizon, NEED_HORIZON)] : []), ...(sigma === null ? [NEED_REPEAT] : [])];
    if (need.length) return { missing: need };
    const v = [...flat(...s.pts), ...(line ? flat(horizon!.a, horizon!.b) : [])];
    const f = (w: number[]) => {
      if (line) {
        const ax = axes(at(w, 2), at(w, 3));
        const [a, b] = [at(w, 0), at(w, 1)];
        const a180 = deg(Math.atan2(ax.up(b) - ax.up(a), ax.along(b) - ax.along(a)));
        return a180 > 90 ? a180 - 180 : a180 <= -90 ? a180 + 180 : a180;
      }
      const [a, o, b] = [at(w, 0), at(w, 1), at(w, 2)];
      return Math.abs(wrap(deg(Math.atan2(a[1] - o[1], a[0] - o[0]) - Math.atan2(b[1] - o[1], b[0] - o[0]))));
    };
    return guard(f(v), margin(f, v, sdPx(v.length, true), t));
  });

  return { release, speed, attitude, attack, shapes, sigmaPx: sigma, used: n, ignored: clock ? m.points.length - n : 0, spanMs: n > 1 ? (ts[n - 1] - ts[0]) * 1000 : 0, gravity: scale ? "known" : "fitted", camera };
}

/** Primer y último segundo (del fichero) con marcas que dependen de que la cámara no se mueva. */
export function cameraRange(m: Measure, clock: Clock | null): [number, number] | null {
  const pts = m.points.filter((p) => !clock || p.t > clock.releaseS + EPS);
  if (!pts.length) return null;
  const all = [...pts, m.horizon, m.scale, m.javelin].flatMap((x) => (x ? [x.t] : []));
  return [Math.min(...all), Math.max(...all)];
}

/** Fotogramas que conviene saltar entre dos puntos: unos 10 ms reales (el margen depende del tiempo que cubren). */
export const pointStep = (frameS: number) => Math.max(1, Math.round(0.01 / frameS));

/** «Medido» = hay algo que se perdería al borrar o cambiar el vídeo. */
export const isMeasured = (m: Measure | null) => Boolean(m && (m.shapes.length || m.points.length || m.horizon || m.scale || m.javelin || m.fixed));
