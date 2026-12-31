/** v3.25 · Mapa mental de un tema, sacado del resumen ya generado (sin IA ni datos nuevos). Puro; sin zod. */
import type { Summary, SummaryBlock } from "@/lib/study/pack-schema";

export type MindNode = { label: string; kind: "root" | "level" | "block" | "concept" | "command" | "trap" | "table" | "mnemonic"; children: MindNode[] };

const LEVELS = [
  ["safe", "Cae seguro"],
  ["probable", "Probable"],
  ["extra", "Si sobra tiempo"],
] as const;

const leaf = (kind: MindNode["kind"], label: string): MindNode => ({ kind, label, children: [] });

function blockNode(b: SummaryBlock): MindNode {
  return {
    kind: "block",
    label: b.title,
    children: [
      ...b.concepts.map((c) => leaf("concept", c)),
      ...b.commands.map((c) => leaf("command", c.syntax)),
      ...b.tables.map((t) => leaf("table", t.title)),
      ...b.traps.map((t) => leaf("trap", t)),
      ...b.mnemonics.map((m) => leaf("mnemonic", m)),
    ],
  };
}

/** Tema → prioridad → bloques → ideas. Los niveles vacíos no salen. */
export function mindMap(s: Summary): MindNode {
  return {
    kind: "root",
    label: s.topic,
    children: LEVELS.flatMap(([k, label]) => (s.levels[k].length ? [{ kind: "level" as const, label, children: s.levels[k].map(blockNode) }] : [])),
  };
}
