// v3.29 F1 · Prepara la figura 3D (human-muscle-rig v1.2.0, © 2026 Robin Neubauer, CC BY 4.0; adaptada de BodyParts3D).
//   npx tsx scripts/figure/build-figure.mts [carpeta con los .zip ya bajados]
// Descarga cada paquete, comprueba su sha256, quita textura y animaciones, cuantiza (KHR_mesh_quantization: sin
// Meshopt, que necesita WebAssembly y la CSP lo bloquea) y escribe:
//   public/figure/<cuerpo>-<modelo>.<sha8>.glb   · el servidor de Next lo manda con gzip (`e2e:figura` lo comprueba)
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
};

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

const files: Record<string, string> = {};
/** Caja de cada cuerpo en reposo [y mínima, y máxima, z del centro], en metros: la cámara lo encuadra con ella. */
const bounds = {} as Record<Body, [number, number, number]>;
const metas = {} as Record<Body, Meta>;
for (const f of existsSync(OUT) ? readdirSync(OUT) : []) if (/^(fe)?male-(lite|full)\./.test(f)) rmSync(path.join(OUT, f));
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
  patches: { male: ${JSON.stringify(patches(metas.male))}, female: ${JSON.stringify(patches(metas.female))} },
};
`,
);
