// v3.29 F5 · Buscar entre todos los ejercicios (propios, recientes y catálogo) en el cliente: sirve sin red. Puro.
import type { FigureBody } from "@/lib/figure/rig-types";

import type { LoadKind } from "./load-types";
import { isUnit, type MuscleUnit, unitsOf } from "./muscle-units";
import type { Muscle } from "./weekly-sets";

export interface ExerciseOption {
  id: string;
  name: string;
  bodyweightFactor: number;
  /** v3.21 · con qué se carga (discos solo con barra) y grupos musculares (series semanales). */
  loadType?: LoadKind;
  primaryMuscle?: Muscle | null;
  secondaryMuscles?: Muscle[];
  /** v3.29 · músculos del catálogo, con más detalle que los grupos: figura y filtro. */
  primaryDetail?: string[];
  secondaryDetail?: string[];
  aliases?: string[];
  equipment?: string[];
  pattern?: MovementPattern | null;
  mine?: boolean;
  /** Orden de uso: 0 es el último que hiciste. Sin él, nunca usado. */
  recent?: number;
}
/** Lo que manda la página: los tuyos, los usados y los que ya salen en ella. El catálogo se baja aparte, una vez por versión. */
export type PickerContext = { known: ExerciseOption[]; version: string; figure: FigureBody };

export const PATTERN_LABEL = {
  SQUAT: "Sentadilla",
  HINGE: "Bisagra de cadera",
  LUNGE: "Zancada",
  HORIZONTAL_PUSH: "Empuje horizontal",
  VERTICAL_PUSH: "Empuje vertical",
  HORIZONTAL_PULL: "Tirón horizontal",
  VERTICAL_PULL: "Tirón vertical",
  CARRY: "Transporte",
  ROTATION: "Rotación",
  OLYMPIC_LIFT: "Olímpicos",
  PLYOMETRIC: "Pliometría",
  ISOLATION: "Aislamiento",
} as const;
export type MovementPattern = keyof typeof PATTERN_LABEL;

/** Un ejercicio propio no lleva equipo: se deduce de con qué se carga. */
const FROM_LOAD: Partial<Record<LoadKind, string>> = { BARBELL: "BARBELL", DUMBBELL: "DUMBBELL", KETTLEBELL: "KETTLEBELL", MACHINE: "MACHINE", CABLE: "CABLE_MACHINE", BODYWEIGHT: "BODYWEIGHT", MEDBALL: "MEDICINE_BALL", BAND: "BAND" };
export const equipmentOf = (e: ExerciseOption): string[] => (e.equipment?.length ? e.equipment : e.loadType && FROM_LOAD[e.loadType] ? [FROM_LOAD[e.loadType]!] : []);
export const primaryUnits = (e: ExerciseOption): MuscleUnit[] => (e.primaryDetail?.length ? e.primaryDetail.filter(isUnit) : e.primaryMuscle ? unitsOf(e.primaryMuscle) : []);

const STOP = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "y"]);
/** Sin tildes, mayúsculas ni signos. */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => {
  const all = s.split(" ").filter(Boolean);
  const kept = all.filter((w) => !STOP.has(w));
  return kept.length ? kept : all;
};

type Keys = { name: string; aliases: string[]; all: string };
const keys = new WeakMap<ExerciseOption, Keys>();
function keysOf(e: ExerciseOption): Keys {
  let k = keys.get(e);
  if (!k) {
    const name = plain(e.name);
    const aliases = (e.aliases ?? []).map(plain);
    keys.set(e, (k = { name, aliases, all: ` ${[name, ...aliases].join(" ")}` }));
  }
  return k;
}

export type ExerciseQuery = { q?: string; muscle?: MuscleUnit | null; equipment?: string | null; pattern?: MovementPattern | null };

/** Todos los que casan, en orden: el nombre o alias exacto, los recientes, los propios y el resto (antes por nombre que por alias). */
export function searchExercises(list: readonly ExerciseOption[], { q = "", muscle, equipment, pattern }: ExerciseQuery): ExerciseOption[] {
  const text = plain(q);
  const tokens = words(text);
  const hits: Array<{ e: ExerciseOption; rank: number; k: Keys }> = [];
  for (const e of list) {
    if (pattern && e.pattern !== pattern) continue;
    if (equipment && !equipmentOf(e).includes(equipment)) continue;
    if (muscle && !primaryUnits(e).includes(muscle)) continue;
    const k = keysOf(e);
    if (!tokens.every((t) => k.all.includes(t.length < 3 ? ` ${t}` : t))) continue;
    const exact = text !== "" && (k.name === text || k.aliases.includes(text));
    const rank = exact ? 0 : e.recent != null ? 1 : e.mine ? 2 : tokens.every((t) => k.name.includes(t)) ? 3 : 4;
    hits.push({ e, rank, k });
  }
  const starts = (k: Keys) => (text && k.name.startsWith(text) ? 0 : 1);
  hits.sort((a, b) => a.rank - b.rank || (a.rank === 1 ? a.e.recent! - b.e.recent! : 0) || starts(a.k) - starts(b.k) || (text ? a.k.name.length - b.k.name.length : 0) || (a.k.name < b.k.name ? -1 : a.k.name > b.k.name ? 1 : 0));
  return hits.map((h) => h.e);
}

/** El catálogo con lo que ya sabía la página por encima (tuyos y recientes). */
export function mergeCatalog(known: readonly ExerciseOption[], catalog: readonly ExerciseOption[]): ExerciseOption[] {
  const ids = new Set(known.map((e) => e.id));
  return [...known, ...catalog.filter((e) => !ids.has(e.id))];
}
