// v3.29 F1 · Prepara la figura 3D (human-muscle-rig v1.2.0, © 2026 Robin Neubauer, CC BY 4.0; adaptada de BodyParts3D).
//   npx tsx scripts/figure/build-figure.mts [carpeta con los .zip ya bajados]
// Descarga cada paquete, comprueba su sha256, quita textura y animaciones, cuantiza (KHR_mesh_quantization: sin
// Meshopt, que necesita WebAssembly y la CSP lo bloquea) y escribe:
//   public/figure/<cuerpo>-<modelo>.<sha8>.glb   · el servidor de Next lo manda con gzip (`e2e:figura` lo comprueba)
//   public/figure/<cuerpo>-move-<clip>.<sha8>.glb · un movimiento (solo huesos), que se baja al pulsar el botón
//   src/lib/figure/rig.generated.ts              · celdas de la paleta, parches y nombres de fichero
// Solo se versionan esos resultados; los paquetes originales, no.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { type Document, NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization } from "@gltf-transform/extensions";
import { prune, quantize } from "@gltf-transform/functions";
import { unzipSync } from "fflate";

const VERSION = "1.2.0";
const BASE = `https://github.com/robin38n/human-muscle-rig/releases/download/v${VERSION}`;
const BODIES = {
  male: { sha256: "12df58cd3180083eba23397c30db46a4d25d173e62f3bf89624a073a59fe68f8", prefix: "human-muscle-rig" },
  female: { sha256: "a7c44c35e1b0991cb231373118858dcd2672d6d5feda5a2929944fee7fdada97", prefix: "human-muscle-rig.female" },
} as const;
type Body = keyof typeof BODIES;

type Meta = {
  attribution: string;
  palette: { cells: number; cellPixels: number; rows: number; shadeMin: number };
  layers: Array<{ id: string; defaultColor: [number, number, number] }>;
  structures: Array<{ id: string; cell: number; layer: string; part?: string; surface?: string[] }>;
  patches: Array<{ cell: number; covering: string; deep: string[]; variants?: string[] }>;
  clips: Array<{ name: string; setup?: string }>;
  setups: Record<string, { props: Array<{ kind: string; at: number[]; axis: "x" | "y"; radius: number; length: number }> }>;
};

// v3.29 F7 · Solo los clips que usa algún ejercicio (`lib/figure/motions.ts`). `side_bend` y `handstand_push_up` no están:
// en el catálogo, la flexión lateral va siempre con carga y el pino, contra una pared, que el modelo no tiene.
const MOTIONS = ["crunch", "chin_up", "push_up", "jumping_jack", "pike_push_up", "squat"] as const;

const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = path.join(ROOT, "public/figure");
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

async function pack(body: Body): Promise<Record<string, Uint8Array>> {
  const name = `human-muscle-rig-${body}-${VERSION}.zip`;
  const local = process.argv[2] ? path.join(process.argv[2], name) : null;
  let zip: Uint8Array;
  if (local && existsSync(local)) zip = readFileSync(local);
  else {
    const res = await fetch(`${BASE}/${name}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    zip = new Uint8Array(await res.arrayBuffer());
  }
  const got = sha256(zip);
  if (got !== BODIES[body].sha256) throw new Error(`${name}: sha256 ${got}, se esperaba ${BODIES[body].sha256}`);
  const files = unzipSync(zip, { filter: (f) => /\.(glb|json)$/.test(f.name) });
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [path.posix.basename(k), v]));
}

const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

/** Sin textura (se pinta con una DataTexture: la incrustada se cargaría por `blob:`, que la CSP no permite) ni clips. */
async function convert(glb: Uint8Array): Promise<Uint8Array> {
  const doc: Document = await io.readBinary(glb);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  // Los muestreadores y sus datos quedan huérfanos al quitar el clip: se borran también (si no, 0,7 MB de más).
  for (const a of doc.getRoot().listAnimations()) {
    for (const s of a.listSamplers()) {
      s.getInput()?.dispose();
      s.getOutput()?.dispose();
    }
    a.dispose();
  }
  await doc.transform(quantize({ quantizationVolume: "scene" }), prune({ keepAttributes: true, keepLeaves: true }));
  return io.writeBinary(doc);
}

const mul = (a: number[], b: number[]) =>
  [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3].map((r) => [0, 1, 2, 3].reduce((n, k) => n + a[k * 4 + r] * b[c * 4 + k], 0)));

/** Un clip suelto: los huesos y sus giros (en 16 bits), sin malla. Con la caja que ocupa [x, y mínima, y máxima, z, radio]. */
async function motion(glb: Uint8Array, name: string) {
  const doc = await io.readBinary(glb);
  const root = doc.getRoot();
  for (const x of [...root.listTextures(), ...root.listMaterials(), ...root.listSkins(), ...root.listMeshes()]) x.dispose();
  const clip = root.listAnimations().find((a) => a.getName() === name);
  if (!clip) throw new Error(`No está el clip ${name}`);
  // Los tiempos se comparten entre clips: se borra solo lo que este no usa
  const mine = new Set(clip.listSamplers().flatMap((s) => [s.getInput(), s.getOutput()]));
  for (const a of root.listAnimations()) if (a !== clip) a.dispose();
  // Dónde están las articulaciones en cada fotograma clave: con eso se encuadra
  const channels = clip.listChannels();
  // «root» se queda en el origen del modelo aunque el cuerpo esté en otro sitio
  const bones = new Set(channels.map((c) => c.getTargetNode()!).filter((n) => n.getName() !== "root"));
  const count = Math.max(...channels.map((c) => c.getSampler()!.getInput()!.getCount()));
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let f = 0; f < count; f++) {
    for (const c of channels) {
      const out = c.getSampler()!.getOutput()!;
      const v: number[] = out.getElement(Math.min(f, out.getCount() - 1), []);
      if (c.getTargetPath() === "rotation") c.getTargetNode()!.setRotation(v as [number, number, number, number]);
      else c.getTargetNode()!.setTranslation(v as [number, number, number]);
    }
    const visit = (n: ReturnType<typeof root.listNodes>[number], parent: number[]) => {
      const m = mul(parent, n.getMatrix());
      if (bones.has(n)) for (const i of [0, 1, 2]) [lo[i], hi[i]] = [Math.min(lo[i], m[12 + i]), Math.max(hi[i], m[12 + i])];
      for (const k of n.listChildren()) visit(k, m);
    };
    for (const n of root.listScenes()[0].listChildren()) visit(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
  for (const s of clip.listSamplers()) {
    const out = s.getOutput()!;
    if (out.getElementSize() === 4) out.setArray(Int16Array.from(out.getArray()!, (v) => Math.round(v * 32767))).setNormalized(true);
  }
  for (const a of root.listAccessors()) if (!mine.has(a)) a.dispose();
  await doc.transform(prune({ keepLeaves: true }));
  const SKIN = 0.11; // de la articulación a la piel (cabeza y manos)
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const box = [(lo[0] + hi[0]) / 2, lo[1] - SKIN, hi[1] + SKIN, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2 + SKIN].map(r3);
  return { glb: await io.writeBinary(doc), box };
}

type Motion = { files: Record<Body, string>; box: Record<Body, number[]>; bars?: Record<Body, number[][]> };
const motions = {} as Record<(typeof MOTIONS)[number], Motion>;
const files: Record<string, string> = {};
/** Caja de cada cuerpo en reposo [y mínima, y máxima, z del centro], en metros: la cámara lo encuadra con ella. */
const bounds = {} as Record<Body, [number, number, number]>;
const metas = {} as Record<Body, Meta>;
for (const f of existsSync(OUT) ? readdirSync(OUT) : []) if (/^(fe)?male-(lite|full|move-\w+)\./.test(f)) rmSync(path.join(OUT, f));
for (const body of Object.keys(BODIES) as Body[]) {
  const { prefix } = BODIES[body];
  const src = await pack(body);
  metas[body] = JSON.parse(new TextDecoder().decode(src[`${prefix}.json`])) as Meta;
  const box = (await io.readBinary(src[`${prefix}.lite.glb`])).getRoot().listMeshes()[0].listPrimitives()[0].getAttribute("POSITION")!;
  const [lo, hi] = [box.getMin([]), box.getMax([])];
  bounds[body] = [lo[1], hi[1], (lo[2] + hi[2]) / 2].map((n) => Math.round(n * 1000) / 1000) as [number, number, number];
  for (const [model, file] of [["lite", `${prefix}.lite.glb`], ["full", `${prefix}.glb`]] as const) {
    const glb = await convert(src[file]);
    const name = `${body}-${model}.${sha256(glb).slice(0, 8)}.glb`;
    writeFileSync(path.join(OUT, name), glb);
    files[`${body}-${model}`] = `/figure/${name}`;
    console.log(`${name}: ${(glb.length / 1e6).toFixed(2)} MB (${(gzipSync(glb).length / 1e6).toFixed(2)} con gzip)`);
  }
  for (const id of MOTIONS) {
    const { glb, box } = await motion(src[`${prefix}.lite.glb`], id);
    const name = `${body}-move-${id}.${sha256(glb).slice(0, 8)}.glb`;
    writeFileSync(path.join(OUT, name), glb);
    console.log(`${name}: ${Math.round(glb.length / 1e3)} KB (${Math.round(gzipSync(glb).length / 1e3)} con gzip)`);
    const m = (motions[id] ??= { files: {} as Record<Body, string>, box: {} as Record<Body, number[]> });
    m.files[body] = `/figure/${name}`;
    m.box[body] = box;
    const setup = metas[body].clips.find((c) => c.name === id)?.setup;
    if (setup) (m.bars ??= {} as Record<Body, number[][]>)[body] = metas[body].setups[setup].props.map((p) => [...p.at, p.axis === "x" ? 1 : 0, p.radius, p.length]);
  }
}

// Las estructuras, sus celdas y capas son las mismas en los dos cuerpos; los parches de `lite` cambian.
const inFigure = (m: Meta) => m.structures.filter((s) => !s.part).map((s) => [s.id, s.cell, m.layers.findIndex((l) => l.id === s.layer)] as const);
if (JSON.stringify(inFigure(metas.male)) !== JSON.stringify(inFigure(metas.female))) throw new Error("Las estructuras de los dos cuerpos ya no coinciden");
const m = metas.male;
const surface = Object.fromEntries(m.structures.filter((s) => !s.part && s.surface).map((s) => [s.id, s.surface]));
const patches = (x: Meta) => x.patches.map((p) => [p.cell, p.covering, p.deep, (p.variants ?? ["full", "lite"]).join("+")]);
writeFileSync(
  path.join(ROOT, "src/lib/figure/rig.generated.ts"),
  `// Generado por scripts/figure/build-figure.mts a partir de human-muscle-rig v${VERSION}. No editar a mano.
// ${m.attribution}
import type { RigData } from "./rig-types";

export const RIG: RigData = {
  files: ${JSON.stringify(files)},
  bounds: ${JSON.stringify(bounds)},
  palette: ${JSON.stringify({ cells: m.palette.cells, cellPixels: m.palette.cellPixels, rows: m.palette.rows, shadeMin: m.palette.shadeMin })},
  layers: ${JSON.stringify(m.layers.map((l) => ({ id: l.id, color: l.defaultColor })))},
  structures: ${JSON.stringify(inFigure(m))},
  surface: ${JSON.stringify(surface)},
  motions: ${JSON.stringify(motions)},
  patches: { male: ${JSON.stringify(patches(metas.male))}, female: ${JSON.stringify(patches(metas.female))} },
};
`,
);
