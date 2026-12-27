// v3.16 V1 · Corte sin recodificar de un .mov HEVC a 240 fps con giro, sonido y B-frames, como los del iPhone (sintético,
// hecho con ffmpeg). Node no reproduce vídeo: que el inicio y los fotogramas sean los marcados se ve en `e2e:video`.
import { readFileSync } from "node:fs";

import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } from "mediabunny";
import { describe, expect, it } from "vitest";

import { cutClip, estimateCut, frameAt, frameTime, openClip, visibleClip } from "./video-cut";

const mov = new Blob([readFileSync("src/test/fixtures/hevc-240fps.mov")]);
const packets = async (b: Blob) => {
  const track = (await new Input({ formats: ALL_FORMATS, source: new BlobSource(b) }).getPrimaryVideoTrack())!;
  const out: Array<{ t: number; data: Uint8Array }> = [];
  for await (const p of new EncodedPacketSink(track).packets()) out.push({ t: p.timestamp, data: p.data });
  return { track, out };
};

describe("cortar vídeo en el navegador", () => {
  it("lee los fotogramas y los fps del .mov HEVC", async () => {
    const c = await openClip(mov);
    expect(c.times).toHaveLength(720);
    expect(c.fps).toBe(240);
    expect(c.duration).toBeCloseTo(3, 2);
  });

  it("corta solo el trozo: mismos fps, códec, giro y bytes de cada fotograma; sin sonido", async () => {
    const c = await openClip(mov);
    const [first, last] = [300, 539]; // 1 s justo, empezando a mitad de grupo (clave en 240)
    const est = estimateCut(c, first, last);
    expect(est.durationS).toBeCloseTo(1, 3);
    expect(est.leadS).toBeCloseTo(0.25, 2);
    const clip = await cutClip(mov, c, first, last);
    const back = await openClip(clip);
    // los 240 marcados y, como mucho, dos más al final (los B-frames necesitan el siguiente para verse)
    expect(back.times.length).toBeGreaterThanOrEqual(240);
    expect(back.times.length).toBeLessThanOrEqual(242);
    expect(back.fps).toBe(240);
    expect(back.times[0]).toBeCloseTo(0, 3);
    expect(back.duration).toBeCloseTo(1, 1);
    // el peso baja en proporción (≈ 1,25 s de 3) y la estimación lo anuncia
    expect(clip.size).toBeLessThan(mov.size * 0.6);
    expect(Math.abs(clip.size - est.bytes)).toBeLessThan(12_000);
    const [a, b] = [await packets(mov), await packets(clip)];
    expect(await b.track.getCodec()).toBe("hevc");
    expect(await b.track.getRotation()).toBe(await a.track.getRotation());
    // sin recodificar: cada fotograma del trozo es idéntico al del original
    const t0 = c.times[first];
    for (const p of b.out) expect(Buffer.compare(p.data, a.out.find((x) => Math.abs(x.t - t0 - p.t) < 1e-3)!.data)).toBe(0);
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip) });
    expect(await input.getAudioTracks()).toHaveLength(0);
    // ni la ubicación ni nada del original que no sea vídeo
    expect(Buffer.from(await clip.arrayBuffer()).includes(Buffer.from("+00.0000"))).toBe(false);
  });

  it("lo que no es un vídeo se dice, no se sube", async () => {
    await expect(openClip(new Blob(["hola, esto no es un vídeo"]))).rejects.toThrow(/no puede leer/);
  });

  it("fotograma ↔ segundo con fps variables", () => {
    const f = { times: [0, 0.01, 0.05, 0.06], fps: 100, duration: 0.07 };
    f.times.forEach((_, i) => expect(frameAt(f.times, frameTime(f, i))).toBe(i));
    expect(frameAt(f.times, 0.049)).toBe(1);
    expect(frameAt(f.times, 9)).toBe(3);
    // si el reproductor acaba antes que el fichero, los que no se ven no cuentan
    expect(visibleClip({ ...f, packets: [] }, 0.05).times).toEqual([0, 0.01]);
    expect(visibleClip({ ...f, packets: [] }, Number.NaN).times).toHaveLength(4);
  });
});
