"use client";

// v3.29 · Un único contexto WebGL por página: el motor es uno y se lo van pasando las figuras que haya.
// La última que lo pide se lo queda; a la anterior se le avisa (`onTaken`) y enseña la silueta 2D.
import type { FigureEngine } from "./engine";

export type StageHost = { el: HTMLElement; onTaken: () => void; onLost: () => void };

let engine: FigureEngine | null = null;
let holder: StageHost | null = null;
let closing: ReturnType<typeof setTimeout> | null = null;

export const stageFree = () => holder === null;

export async function claimStage(host: StageHost): Promise<FigureEngine | null> {
  const prev = holder;
  holder = host;
  if (closing) clearTimeout(closing);
  closing = null;
  if (prev && prev !== host) prev.onTaken();
  const { FigureEngine } = await import("./engine");
  if (holder !== host) return null; // otra figura lo ha pedido mientras tanto
  engine ??= new FigureEngine();
  engine.onLost = () => {
    const h = holder;
    destroy();
    h?.onLost();
  };
  host.el.append(engine.canvas);
  return engine;
}

/** Al salir se libera todo; con un respiro, por si la página siguiente (o el panel ampliado) lo vuelve a pedir. */
export function releaseStage(host: StageHost) {
  if (holder !== host) return;
  holder = null;
  closing = setTimeout(destroy, 250);
}

function destroy() {
  if (closing) clearTimeout(closing);
  closing = null;
  holder = null;
  engine?.dispose();
  engine = null;
}
