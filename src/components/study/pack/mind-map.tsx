import { mindMap, type MindNode } from "@/lib/study/mind-map";
import type { Summary } from "@/lib/study/pack-schema";

const PREFIX: Partial<Record<MindNode["kind"], string>> = { trap: "⚠️ Trampa: ", mnemonic: "🧠 ", table: "▦ " };
const BOX: Record<MindNode["kind"], string> = {
  root: "border-2 border-primary bg-primary/10 text-base font-semibold",
  level: "border-primary/60 font-semibold",
  block: "border-border bg-card font-medium",
  concept: "border-border",
  command: "border-border bg-muted font-mono",
  trap: "border-amber-500/60",
  table: "border-border",
  mnemonic: "border-border",
};

function Branch({ node }: { node: MindNode }) {
  const label = (
    <span className={`inline-block max-w-full rounded-lg border px-2 py-1 break-words ${BOX[node.kind]}`}>
      {PREFIX[node.kind]}
      {node.label}
    </span>
  );
  if (!node.children.length) return <li className="mind-node">{label}</li>;
  return (
    <li className="mind-node">
      {/* Las ramas de tema y prioridad nacen abiertas; las ideas de cada bloque, plegadas */}
      <details open={node.kind !== "block"}>
        <summary className="flex min-h-11 cursor-pointer items-center gap-1">{label}</summary>
        <ul className="ml-3 grid gap-1 border-l-2 border-primary/30 pl-3">
          {node.children.map((c, i) => (
            <Branch key={i} node={c} />
          ))}
        </ul>
      </details>
    </li>
  );
}

/** v3.25 · Mapa mental del tema como árbol de ramas: se lee a 390 px sin desplazar en horizontal y con lector de pantalla. */
export function MindMap({ summary }: { summary: Summary }) {
  return (
    <details className="rounded-lg border p-3 text-sm" data-testid="mind-map">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">🗺 Mapa mental</summary>
      <ul className="mt-2 grid gap-1">
        <Branch node={mindMap(summary)} />
      </ul>
    </details>
  );
}
