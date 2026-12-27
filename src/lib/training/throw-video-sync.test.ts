import { describe, expect, it } from "vitest";

import { frameGap, frameOf, instantAt, playbackRate, position, timeline, track } from "./throw-video-sync";

const frames = (fps: number, n: number) => ({ times: Array.from({ length: n }, (_, i) => i / fps), fps, duration: n / fps });
// A: 60 fps, suelta en el fotograma 90 (1,5 s). B: 240 fps, suelta en el 240 (1 s).
const a = track(frames(60, 180), 1.5, 60);
const b = track(frames(240, 480), 1, 240);

describe("sincronía de dos vídeos (V2)", () => {
  it("los dos sueltan en el instante 0", () => {
    expect([frameOf(a, 0), frameOf(b, 0)]).toEqual([90, 240]);
  });

  it("paso a paso: un paso es un fotograma del vídeo de más fps y el de 60 cambia cada 4, sin deriva", () => {
    const line = timeline([a, b]);
    expect(frameGap(b)).toBeCloseTo(1 / 240, 9);
    let i = instantAt(line, 0);
    for (let n = 0; n <= 200; n++, i++) expect([frameOf(a, line[i]), frameOf(b, line[i])]).toEqual([90 + Math.floor(n / 4), 240 + n]);
    for (let n = 0, j = instantAt(line, 0); n <= 200; n++, j--) expect([frameOf(a, line[j]), frameOf(b, line[j])]).toEqual([90 + Math.floor(-n / 4), 240 - n]);
  });

  it("cámara lenta convertida: 240 fps guardados a 30 se leen en tiempo real y se reproducen 8 veces más deprisa", () => {
    const slow = track(frames(30, 480), 8, 240); // el fotograma 240 está en el segundo 8 del fichero
    expect(slow.scale).toBeCloseTo(0.125, 9);
    expect([frameOf(slow, 0), frameOf(slow, 0.5), frameOf(b, 0.5)]).toEqual([240, 360, 360]);
    expect(playbackRate(slow, 0.25)).toBeCloseTo(2, 9);
    expect(playbackRate(b, 0.25)).toBeCloseTo(0.25, 9);
  });

  it("fps variables: manda la marca de tiempo, no el número de fotograma", () => {
    const vfr = track({ times: [0, 0.01, 0.05, 0.06, 0.2], fps: 100, duration: 0.21 }, 0.05, 100);
    expect([frameOf(vfr, -0.001), frameOf(vfr, 0), frameOf(vfr, 0.1), frameOf(vfr, 0.15)]).toEqual([1, 2, 3, 4]);
  });

  it("fuera del vídeo se queda en el extremo y el reloj sigue con el otro", () => {
    const short = track(frames(240, 24), 0.05, 240);
    const line = timeline([short, a]);
    expect(line[0]).toBeCloseTo(-1.5, 9);
    expect(line.at(-1)).toBeCloseTo(179 / 60 - 1.5, 9);
    expect([position(short, -1), position(short, 0), position(short, 1)]).toEqual(["before", "in", "after"]);
    expect([frameOf(short, -1), frameOf(short, 1)]).toEqual([0, 23]);
  });

  it("el ajuste a mano desplaza solo ese vídeo", () => {
    const moved = track(frames(60, 180), 1.5, 60, 1 / 60);
    expect([frameOf(moved, 0), frameOf(a, 0)]).toEqual([91, 90]);
  });
});
