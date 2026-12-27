import { BlobSource, BufferTarget, Conversion, EncodedPacketSink, Input, MP4, Mp4OutputFormat, Output, QTFF, WEBM } from "mediabunny";

/**
 * v3.16 V1 · Corte en el navegador **sin recodificar** (copia los fotogramas ya comprimidos): conserva fps, calidad y giro, y
 * vale para el HEVC en `.mov` del iPhone aunque el navegador no sepa codificarlo. Se carga solo al abrir el vídeo (pesa).
 * El fichero cortado empieza en el fotograma clave anterior al inicio marcado (si no, no se podría descodificar); el
 * reproductor lo salta, pero esos fotogramas viajan en el fichero y la pantalla lo dice.
 */
export class CannotCutError extends Error {}

export type Frames = {
  /** Segundo de cada fotograma, en orden de presentación (el iPhone graba con fps variables: no vale nº ÷ fps). */
  times: number[];
  /** Fotogramas por segundo del fichero recibido (mediana), sin inventar nada: null con menos de 2 fotogramas. */
  fps: number | null;
  duration: number;
};
type Packet = { t: number; end: number; bytes: number; key: boolean };
export type OpenClip = Frames & { packets: Packet[] };

const inputOf = (blob: Blob) => new Input({ formats: [MP4, QTFF, WEBM], source: new BlobSource(blob) });

export async function openClip(blob: Blob): Promise<OpenClip> {
  const input = inputOf(blob);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new CannotCutError("El fichero no tiene vídeo");
    const packets: Packet[] = [];
    for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) packets.push({ t: p.timestamp, end: p.timestamp + p.duration, bytes: p.byteLength, key: p.type === "key" });
    // Los anteriores al segundo 0 son el arranque oculto de un clip ya cortado: no se ven
    const times = packets.map((p) => p.t).filter((t) => t > -1e-4).sort((a, b) => a - b);
    if (!times.length) throw new CannotCutError("El fichero no tiene fotogramas");
    const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0).sort((a, b) => a - b);
    return { packets, times, fps: gaps.length ? Math.round(1 / gaps[Math.floor(gaps.length / 2)]) : null, duration: Math.max(...packets.slice(-32).map((p) => p.end), times[times.length - 1]) };
  } catch (err) {
    if (err instanceof CannotCutError) throw err;
    throw new CannotCutError("Este navegador no puede leer el vídeo", { cause: err });
  } finally {
    input.dispose();
  }
}

/**
 * Deja solo los fotogramas que el reproductor enseña: si para él el vídeo acaba antes que el último fotograma del fichero
 * (vídeos recortados en el móvil sin reescribirlos), contar los de más daría fotogramas que no se ven.
 */
export function visibleClip(c: OpenClip, mediaDuration: number): OpenClip {
  if (!Number.isFinite(mediaDuration) || mediaDuration <= 0) return c;
  const times = c.times.filter((t) => t < mediaDuration - 1e-3);
  return times.length ? { ...c, times, duration: Math.min(c.duration, mediaDuration) } : c;
}

/** Segundo que cae dentro del fotograma `i` (a mitad de su duración: ningún navegador lo redondea al vecino). */
export function frameTime({ times, duration }: Frames, i: number): number {
  const next = times[i + 1] ?? Math.max(duration, times[i]);
  return Math.max(0, (times[i] + next) / 2);
}

/** Fotograma que se ve en el segundo `t`. */
export function frameAt(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (times[m] <= t + 1e-6) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/** Fin del corte: el fotograma marcado entra entero. */
const endOf = (c: Frames, last: number) => c.times[last + 1] ?? c.duration;

/** Un pelo antes del fotograma siguiente, para que no entre. Con B-frames puede colarse alguno (1–2): lo piden los anteriores. */
const trimEnd = (c: Frames, last: number) => endOf(c, last) - Math.max(0, endOf(c, last) - c.times[last]) * 0.1;

/** Lo que pesará el trozo (desde el fotograma clave anterior al inicio) y cuánto vídeo previo arrastra. */
export function estimateCut(c: OpenClip, first: number, last: number): { bytes: number; durationS: number; leadS: number } {
  const start = c.times[first];
  const end = endOf(c, last);
  let from = 0;
  c.packets.forEach((p, i) => {
    if (p.key && p.t <= start + 1e-6) from = i;
  });
  let bytes = 0;
  for (let i = from; i < c.packets.length; i++) if (c.packets[i].t < end - 1e-6) bytes += c.packets[i].bytes;
  return { bytes, durationS: end - start, leadS: Math.max(0, start - c.packets[from].t) };
}

/** Corta del fotograma `first` al `last` (incluidos). Sin audio ni metadatos (fecha, ubicación, móvil). */
export async function cutClip(blob: Blob, c: OpenClip, first: number, last: number, onProgress?: (p: number) => void): Promise<Blob> {
  const input = inputOf(blob);
  try {
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const conversion = await Conversion.init({
      input,
      output,
      trim: { start: c.times[first], end: trimEnd(c, last) },
      copy: { mode: "forced", boundaryPolicy: "expand" },
      video: (_t, n) => (n > 1 ? { discard: true } : {}),
      audio: { discard: true },
      tags: {},
      showWarnings: false,
    });
    if (!conversion.isValid) throw new CannotCutError("Este vídeo no se puede cortar sin recodificarlo");
    if (onProgress) conversion.onProgress = onProgress;
    await conversion.execute();
    if (!target.buffer?.byteLength) throw new CannotCutError("El corte salió vacío");
    return new Blob([target.buffer], { type: "video/mp4" });
  } catch (err) {
    if (err instanceof CannotCutError) throw err;
    throw new CannotCutError("Este navegador no ha podido cortar el vídeo", { cause: err });
  } finally {
    input.dispose();
  }
}
