"use client";

// v3.29 · Motor de la figura 3D. Solo se importa en diferido (`stage.ts`): three no entra en el JS de ninguna página.
// Dibuja solo cuando algo cambia (`invalidate`), nunca en bucle.
import {
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  NoColorSpace,
  type Object3D,
  PerspectiveCamera,
  RGBAFormat,
  Scene,
  SRGBColorSpace,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { type FigureJoint, type FigureMarker, JOINT_IDS, type JointId, JOINTS } from "./joints";
import { cellColors, type FigurePaint, paintPalette, PALETTE_HEIGHT, PALETTE_WIDTH, selectionColor, structureAt } from "./palette";
import { RIG } from "./rig.generated";
import type { FigureBody, FigureModel } from "./rig-types";

export type FigureView = "front" | "back" | "side";
const AZIMUTH: Record<FigureView, number> = { front: -0.32, back: Math.PI, side: -Math.PI / 2 };

const FOV = 28;
/** Aire alrededor del cuerpo entero, y lo más cerca que se revisó el modelo (metros que abarca la cámara). */
const FIT = 1.08;
const MIN_HEIGHT = 0.9;
const TILT = { min: -0.26, max: 1.05 };
const TURN_MS = 320;
/** Lo cerca que hay que tocar de una articulación, en píxeles: un dedo. */
const JOINT_PX = 20;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class FigureEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 20);
  private figure = new Group();
  private paletteData = new Uint8Array(PALETTE_WIDTH * PALETTE_HEIGHT * 4);
  private palette: DataTexture;
  private ids: DataTexture;
  private material: MeshStandardMaterial;
  private idMaterial: MeshBasicMaterial;
  private pickTarget = new WebGLRenderTarget(1, 1, { depthBuffer: true });
  private loaded: string | null = null;
  private loadToken = 0;
  private body: FigureBody = "male";
  private model: FigureModel = "lite";
  private paint: FigurePaint = [];
  private selected: readonly string[] = [];
  private markers: readonly FigureMarker[] = [];
  private balls: Mesh[] = [];
  private azimuth = AZIMUTH.front;
  private tilt = 0.04;
  /** Acercamiento: 1 = cuerpo entero. */
  private closer = 1;
  /** Lo que se ha subido o bajado del centro del cuerpo, en metros. */
  private lift = 0;
  private frame = 0;
  private turn = 0;
  private dead = false;
  /** El navegador ha quitado el contexto (memoria, pestaña en segundo plano). */
  onLost: (() => void) | null = null;
  private frames = 0;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "display:block;width:100%;height:100%";
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setClearColor(0x000000, 0);
    this.canvas.addEventListener("webglcontextlost", this.lost);

    this.palette = new DataTexture(this.paletteData, PALETTE_WIDTH, PALETTE_HEIGHT, RGBAFormat);
    this.palette.colorSpace = SRGBColorSpace;
    this.palette.minFilter = this.palette.magFilter = LinearFilter;
    // Una textura aparte con el número de celda: tocar = dibujar un píxel con ella y leerlo (exacto, también con el modelo completo).
    const { cells } = RIG.palette;
    const ids = new Uint8Array(cells * 4);
    for (let c = 0; c < cells; c++) ids.set([c & 255, c >> 8, 255, 255], c * 4);
    this.ids = new DataTexture(ids, cells, 1, RGBAFormat);
    this.ids.colorSpace = NoColorSpace;
    this.ids.minFilter = this.ids.magFilter = NearestFilter;
    this.ids.needsUpdate = true;
    this.material = new MeshStandardMaterial({ map: this.palette, roughness: 0.72, metalness: 0, side: DoubleSide });
    this.idMaterial = new MeshBasicMaterial({ map: this.ids, side: DoubleSide, toneMapped: false });

    const key = new DirectionalLight(0xffffff, 2.1);
    key.position.set(-1.6, 2.2, 3);
    const rim = new DirectionalLight(0xffffff, 0.7);
    rim.position.set(2.4, 1.4, 1.2);
    // La luz va con la cámara: la espalda se ve igual de clara que el pecho.
    this.camera.add(key, rim, key.target, rim.target);
    key.target.position.set(0, 0, -4);
    rim.target.position.set(0, 0, -4);
    this.scene.add(new HemisphereLight(0xffffff, 0x55585f, 1.25), this.camera, this.figure);
    this.repaint();
    this.place();
  }

  private lost = (e: Event) => {
    e.preventDefault();
    if (!this.dead) this.onLost?.();
  };

  /** Carga el cuerpo y el modelo pedidos (si ya están, no hace nada). Una carga más nueva anula la anterior. */
  async load(body: FigureBody, model: FigureModel, signal?: AbortSignal): Promise<boolean> {
    const key = `${body}-${model}`;
    const token = ++this.loadToken;
    if (this.loaded === key) return true;
    const res = await fetch(RIG.files[key], { signal });
    if (!res.ok) throw new Error(`figura: HTTP ${res.status}`);
    const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), "");
    if (this.dead || token !== this.loadToken) {
      disposeTree(gltf.scene);
      return false;
    }
    this.clearFigure();
    gltf.scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      (o.material as Material).dispose();
      o.material = this.material;
      o.frustumCulled = false; // con huesos, la caja de reposo no vale
    });
    this.figure.add(gltf.scene);
    this.loaded = key;
    this.body = body;
    this.model = model;
    this.repaint();
    this.placeMarkers();
    this.invalidate();
    return true;
  }

  setPaint(paint: FigurePaint) {
    this.paint = paint;
    this.repaint();
    this.invalidate();
  }

  setSelected(ids: readonly string[]) {
    this.selected = ids;
    this.repaint();
    this.invalidate();
  }

  setMarkers(markers: readonly FigureMarker[]) {
    this.markers = markers;
    this.placeMarkers();
    this.invalidate();
  }

  /** Una bola en cada articulación marcada, que se ve desde cualquier lado. */
  private placeMarkers() {
    for (const b of this.balls) {
      b.removeFromParent();
      b.geometry.dispose();
      (b.material as Material).dispose();
    }
    this.balls = [];
    const root = this.figure.children[0];
    if (!root) return;
    for (const m of this.markers) {
      const at = this.jointPosition(m.at);
      if (!at) continue;
      const { radius } = JOINTS[m.at.slice(0, -2) as FigureJoint];
      const color = new Color().setRGB(m.color[0] / 255, m.color[1] / 255, m.color[2] / 255, SRGBColorSpace);
      const ball = new Mesh(new SphereGeometry(radius, 24, 16), new MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.88, depthTest: false }));
      ball.renderOrder = 1;
      ball.position.copy(root.worldToLocal(at));
      root.add(ball);
      this.balls.push(ball);
    }
  }

  private jointPosition(id: JointId): Vector3 | null {
    const bone: Object3D | undefined = this.figure.getObjectByName(`${JOINTS[id.slice(0, -2) as FigureJoint].bone}${id.slice(-2)}`);
    if (!bone) return null;
    this.figure.updateWorldMatrix(true, true);
    return bone.getWorldPosition(new Vector3());
  }

  /** Articulación bajo el dedo, o `null`. Si dos caen juntas (de lado), la que está delante. */
  pickJoint(x: number, y: number): JointId | null {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h || !this.loaded) return null;
    this.place();
    this.camera.updateMatrixWorld();
    const near = JOINT_IDS.flatMap((id) => {
      const p = this.jointPosition(id)?.project(this.camera);
      return p && Math.hypot(((p.x + 1) / 2) * w - x, ((1 - p.y) / 2) * h - y) <= JOINT_PX ? [{ id, depth: p.z }] : [];
    });
    return near.sort((a, b) => a.depth - b.depth)[0]?.id ?? null;
  }

  private repaint() {
    const current = new Map(this.paint);
    const marked: FigurePaint = this.selected.map((id) => [id, selectionColor(current.get(id))] as const);
    paintPalette(cellColors([...marked, ...this.paint], this.body, this.model), this.paletteData);
    this.palette.needsUpdate = true;
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.place();
    this.draw();
  }

  /** Arrastrar: radianes que gira el cuerpo y lo que sube o baja la cámara. */
  rotate(dAzimuth: number, dTilt = 0) {
    cancelAnimationFrame(this.turn);
    this.azimuth += dAzimuth;
    this.tilt = clamp(this.tilt + dTilt, TILT.min, TILT.max);
    this.invalidate();
  }

  /** `factor` > 1 acerca. Al acercar se puede subir y bajar por el cuerpo (`pan`). */
  zoom(factor: number) {
    this.closer = clamp(this.closer * factor, 1, this.fitHeight / MIN_HEIGHT);
    this.pan(0);
  }

  pan(dyPixels: number) {
    const height = this.fitHeight / this.closer;
    const slack = (this.fitHeight - height) / 2;
    this.lift = clamp(this.lift + (dyPixels * height) / (this.canvas.clientHeight || 1), -slack, slack);
    this.invalidate();
  }

  get zoomed() {
    return this.closer > 1.01;
  }

  private get fitHeight() {
    const [lo, hi] = RIG.bounds[this.body];
    return (hi - lo) * FIT;
  }

  view(v: FigureView, animate: boolean) {
    cancelAnimationFrame(this.turn);
    this.tilt = 0.04;
    const from = this.azimuth;
    // Por el camino corto
    const to = from + ((((AZIMUTH[v] - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    if (!animate) {
      this.azimuth = to;
      return this.invalidate();
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / TURN_MS, 0, 1);
      this.azimuth = from + (to - from) * (1 - (1 - t) ** 3);
      this.place();
      this.draw();
      if (t < 1 && !this.dead) this.turn = requestAnimationFrame(step);
    };
    this.turn = requestAnimationFrame(step);
  }

  /** Estructura bajo un punto del lienzo (en píxeles CSS) o `null`. */
  pick(x: number, y: number): string | null {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h || !this.loaded) return null;
    this.place();
    this.camera.setViewOffset(w, h, Math.floor(x), Math.floor(y), 1, 1);
    this.swapMaterial(this.idMaterial);
    for (const b of this.balls) b.visible = false;
    this.renderer.setRenderTarget(this.pickTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    const px = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, px);
    this.renderer.setRenderTarget(null);
    this.swapMaterial(this.material);
    for (const b of this.balls) b.visible = true;
    this.camera.clearViewOffset();
    return px[2] === 255 && px[3] === 255 ? structureAt(px[0] + (px[1] << 8), this.body) : null;
  }

  private swapMaterial(m: Material) {
    this.figure.traverse((o) => {
      if (o instanceof SkinnedMesh) o.material = m;
    });
  }

  /** Pide un fotograma (uno solo aunque se llame varias veces). */
  invalidate() {
    if (this.frame || this.dead) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.place();
      this.draw();
    });
  }

  private place() {
    // Si el hueco es más estrecho que la figura, se aleja lo justo para que quepan los brazos.
    const fit = Math.max(1, 0.46 / this.camera.aspect);
    const [lo, hi, z] = RIG.bounds[this.body];
    const y = (lo + hi) / 2 + this.lift;
    const dist = ((this.fitHeight / this.closer) * fit) / (2 * Math.tan((FOV * Math.PI) / 360));
    this.figure.rotation.y = this.azimuth;
    for (const c of this.figure.children) c.position.z = -z; // gira sobre su eje, no sobre el origen del modelo
    this.camera.position.set(0, y + Math.sin(this.tilt) * dist, Math.cos(this.tilt) * dist);
    this.camera.lookAt(0, y, 0);
    this.camera.updateProjectionMatrix();
  }

  private draw() {
    if (this.dead || !this.loaded) return;
    this.renderer.render(this.scene, this.camera);
    // Nº de fotogramas dibujados: en reposo no sube (lo vigila `e2e:figura`).
    this.canvas.dataset.frames = String(++this.frames);
  }

  private clearFigure() {
    for (const b of this.balls) (b.material as Material).dispose(); // la geometría la suelta disposeTree
    this.balls = [];
    for (const c of [...this.figure.children]) {
      this.figure.remove(c);
      disposeTree(c);
    }
    this.loaded = null;
  }

  /** Suelta la memoria y el contexto WebGL (Safari del iPhone limita cuántos puede haber). */
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.turn);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.clearFigure();
    for (const x of [this.palette, this.ids, this.material, this.idMaterial, this.pickTarget]) x.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

function disposeTree(root: { traverse: (f: (o: unknown) => void) => void }) {
  root.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
    if (o instanceof SkinnedMesh) o.skeleton.dispose();
  });
}
