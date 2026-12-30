// v3.21 · Tipos de serie y superseries. Puro (sin zod ni BD): lo usan el formulario, el servidor y los recuentos.
export type SetKind = "DROP" | "CLUSTER" | "AMRAP";
export const SET_KINDS = ["DROP", "CLUSTER", "AMRAP"] as const;
export const SET_KIND_LABEL: Record<SetKind, string> = { DROP: "Descendente", CLUSTER: "Cluster", AMRAP: "AMRAP" };

type Kinded = { isWarmup?: boolean | null; setType?: SetKind | null };

/** ¿Cuenta como una serie? La descendente es la continuación de la anterior: suma kilos, no una serie más. */
export const countsAsSet = (s: Kinded & { reps?: number | null }) => !s.isWarmup && s.setType !== "DROP" && (s.reps ?? 0) > 0;

/**
 * ¿Sirve para estimar la 1RM? La descendente va fatigada y el cluster lleva pausas dentro: las fórmulas de
 * repeticiones seguidas no valen y darían un número falso.
 */
export const estimatesRm = (s: Kinded) => !s.isWarmup && s.setType !== "DROP" && s.setType !== "CLUSTER";

export type TypedSet = Kinded & { exerciseId: string; reps: number; clusterReps?: number | null; clusterRestSec?: number | null; groupKey?: number | null };

/**
 * Deja las series coherentes antes de guardarlas:
 * - calentamiento = sin tipo; una descendente sin serie efectiva del mismo ejercicio justo antes es una serie normal;
 * - los datos de cluster solo van en un cluster, y el bloque es menor que el total;
 * - una superserie son series seguidas con el mismo número y al menos dos ejercicios distintos; se renumeran 1, 2, 3…
 */
export function normalizeSets<T extends TypedSet>(sets: T[]): T[] {
  const typed = sets.map((s, i) => {
    const prev = sets[i - 1];
    let setType = s.isWarmup ? null : (s.setType ?? null);
    if (setType === "DROP" && (!prev || prev.isWarmup || prev.exerciseId !== s.exerciseId)) setType = null;
    const cluster = setType === "CLUSTER";
    const clusterReps = cluster && s.clusterReps && s.clusterReps < s.reps ? s.clusterReps : null;
    return { ...s, setType, clusterReps, clusterRestSec: cluster ? (s.clusterRestSec ?? null) : null };
  });
  let next = 0;
  for (let i = 0; i < typed.length; ) {
    const key = typed[i].groupKey ?? null;
    let j = i + 1;
    while (j < typed.length && (typed[j].groupKey ?? null) === key) j++;
    const isGroup = key != null && new Set(typed.slice(i, j).map((s) => s.exerciseId)).size > 1;
    const n = isGroup ? ++next : null;
    for (let k = i; k < j; k++) typed[k].groupKey = n;
    i = j;
  }
  return typed;
}

/** «6 (2+2+2)», «8 (3+3+2)»; sin bloque, solo el total. */
export function clusterText(reps: number, block: number | null | undefined): string {
  if (!block || block >= reps) return String(reps);
  const parts = Array.from({ length: Math.floor(reps / block) }, () => block);
  if (reps % block) parts.push(reps % block);
  return `${reps} (${parts.join("+")})`;
}

// --- Superseries en el formulario: cada ejercicio puede ir unido al anterior (`linked`) ---

export type LinkedBlock = { linked?: boolean; sets: Array<Kinded & { done?: boolean }> };
export type GroupInfo = { group: number; pos: number; size: number; start: number };

/** Por ejercicio: su superserie (1, 2…), su puesto y cuántos son; null si va suelto. El primero nunca va unido. */
export function groupsOf(blocks: Array<{ linked?: boolean }>): Array<GroupInfo | null> {
  const out: Array<GroupInfo | null> = [];
  let group = 0;
  for (let i = 0; i < blocks.length; ) {
    let j = i + 1;
    while (j < blocks.length && blocks[j].linked) j++;
    const size = j - i;
    if (size > 1) group++;
    for (let k = i; k < j; k++) out.push(size > 1 ? { group, pos: k - i, size, start: i } : null);
    i = j;
  }
  return out;
}

/** «Superserie 1» con dos ejercicios, «Circuito 1» con tres o más. */
export const groupLabel = (g: Pick<GroupInfo, "group" | "size">) => `${g.size > 2 ? "Circuito" : "Superserie"} ${g.group}`;

/** Quita un ejercicio sin que el siguiente de su superserie quede unido a otro que no le toca. */
export function removeBlock<T extends { linked?: boolean }>(blocks: T[], index: number): T[] {
  const gone = blocks[index];
  return blocks.flatMap((b, i) => (i === index ? [] : [i === index + 1 && b.linked && !gone.linked ? { ...b, linked: false } : b]));
}

const rounds = (b: LinkedBlock) => b.sets.flatMap((s, i) => (s.isWarmup || s.setType === "DROP" ? [] : [i]));

/**
 * Qué toca al terminar una serie: la descendente que la sigue (sin descanso), el siguiente ejercicio de la superserie en la
 * misma ronda (sin descanso) o descansar. Las de calentamiento descansan siempre.
 */
export function afterSet(blocks: LinkedBlock[], block: number, set: number): { rest: boolean; next: { block: number; set: number } | null } {
  const b = blocks[block];
  const s = b?.sets[set];
  if (!s || s.isWarmup) return { rest: true, next: null };
  if (b.sets[set + 1]?.setType === "DROP" && !b.sets[set + 1].isWarmup) return { rest: false, next: b.sets[set + 1].done ? null : { block, set: set + 1 } };
  const g = groupsOf(blocks)[block];
  if (!g) return { rest: true, next: null };
  let head = set;
  while (head > 0 && b.sets[head].setType === "DROP") head--;
  const round = rounds(b).indexOf(head);
  for (let k = block + 1; k < g.start + g.size; k++) {
    const i = rounds(blocks[k])[round];
    if (i != null && !blocks[k].sets[i].done) return { rest: false, next: { block: k, set: i } };
  }
  return { rest: true, next: null };
}
