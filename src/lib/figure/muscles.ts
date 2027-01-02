// v3.29 F2 · De nuestros grupos musculares a las estructuras de la figura. Puro.
import { isUnit, MUSCLE_UNITS, type MuscleKey, muscleKeyLabel, type MuscleUnit, unitGroup, unitsOf } from "@/lib/training/muscle-units";
import { MUSCLES, type Muscle } from "@/lib/training/weekly-sets";

import { bothSides, structureLabel } from "./names";
import { type FigurePaint, STRUCTURE_IDS } from "./palette";
import type { Rgb } from "./rig-types";

/** Estructuras (sin lado) de cada músculo. Ninguna está en dos: tocarla dice uno solo. Los grupos se componen de estos. */
export const MUSCLE_STRUCTURES: Record<MuscleUnit, readonly string[]> = {
  CHEST: ["pectoralis_major_clavicular", "pectoralis_major_sternocostal", "pectoralis_major_abdominal", "pectoralis_minor"],
  LATS: ["latissimus_dorsi", "rhomboids", "teres_major"],
  TRAPS: ["trapezius_upper", "trapezius_middle", "trapezius_lower"],
  LOWER_BACK: ["erector_spinae", "deep_spinal_muscles"],
  SHOULDERS: ["deltoid_anterior", "deltoid_lateral", "deltoid_posterior", "supraspinatus", "infraspinatus", "teres_minor", "subscapularis"],
  BICEPS: ["biceps_brachii_long", "biceps_brachii_short", "brachialis", "coracobrachialis"],
  TRICEPS: ["triceps_long", "triceps_lateral", "triceps_medial", "anconeus"],
  FOREARMS: [
    "brachioradialis",
    "pronator_teres",
    "flexor_carpi_radialis",
    "flexor_carpi_ulnaris",
    "palmaris_longus",
    "flexor_digitorum_superficialis",
    "flexor_digitorum_profundus",
    "flexor_pollicis_longus",
    "extensor_carpi_radialis_longus",
    "extensor_carpi_radialis_brevis",
    "extensor_carpi_ulnaris",
    "extensor_digitorum",
    "thumb_extensors",
    "supinator",
    "pronator_quadratus",
  ],
  CORE: ["rectus_abdominis", "external_oblique", "internal_oblique", "transversus_abdominis", "quadratus_lumborum"],
  QUADS: ["rectus_femoris", "vastus_lateralis", "vastus_medialis", "vastus_intermedius"],
  HAMSTRINGS: ["biceps_femoris_long", "biceps_femoris_short", "semitendinosus", "semimembranosus"],
  GLUTES: ["gluteus_maximus", "gluteus_medius", "gluteus_minimus"],
  ADDUCTORS: ["adductor_longus", "adductor_brevis", "adductor_magnus", "gracilis", "pectineus"],
  TIBIALIS: ["tibialis_anterior"],
  NECK: ["sternocleidomastoid", "scalenes", "levator_scapulae", "splenius", "semispinalis_capitis"],
  CALVES: ["gastrocnemius_medial", "gastrocnemius_lateral", "soleus"],
};

const IDS = Object.fromEntries(MUSCLE_UNITS.map((u) => [u, bothSides(MUSCLE_STRUCTURES[u], STRUCTURE_IDS)])) as Record<MuscleUnit, string[]>;
/** Ids con lado de un grupo o de un músculo. */
export const muscleIds = (m: MuscleKey): string[] => unitsOf(m).flatMap((u) => IDS[u]);

const UNIT_OF = new Map(MUSCLE_UNITS.flatMap((u) => IDS[u].map((id) => [id, u] as const)));
/** Músculo del catálogo al que pertenece una estructura (`null`: hueso). */
export const unitOf = (id: string): MuscleUnit | null => UNIT_OF.get(id) ?? null;
/** Grupo al que pertenece una estructura (`null`: hueso, o un músculo sin grupo). */
export function muscleOf(id: string): Muscle | null {
  const u = UNIT_OF.get(id);
  return u ? unitGroup(u) : null;
}

// Papel en el ejercicio
export type Role = "primary" | "secondary";
export type Worked = { primary: MuscleKey[]; secondary: MuscleKey[] };
export const ROLE_RGB: Record<Role, Rgb> = { primary: [214, 52, 42], secondary: [228, 142, 44] };
export const ROLE_LABEL: Record<Role, string> = { primary: "Principales", secondary: "Secundarios" };
export const rgbCss = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

/** Papel de cada músculo: el principal manda y «cuerpo entero» no tapa a los que tienen el suyo. */
export function roleByUnit({ primary, secondary }: Worked): Partial<Record<MuscleUnit, Role>> {
  const out: Partial<Record<MuscleUnit, Role>> = {};
  for (const [list, role] of [[primary, "primary"], [secondary, "secondary"]] as const) for (const m of list) for (const u of unitsOf(m)) out[u] ??= role;
  return out;
}

export function workedPaint(w: Worked): FigurePaint {
  const roles = roleByUnit(w);
  const of = (role: Role) => MUSCLE_UNITS.filter((u) => roles[u] === role).flatMap((u) => IDS[u].map((id) => [id, ROLE_RGB[role]] as const));
  return [...of("primary"), ...of("secondary")];
}

/** Lo que se dice al tocar: la estructura y, si trabaja, su papel. */
export function describeWorked(id: string, w: Worked): string {
  const unit = UNIT_OF.get(id);
  const role = unit && roleByUnit(w)[unit];
  return `${structureLabel(id)}${role ? ` · ${role === "primary" ? "principal" : "secundario"}` : ""}`;
}

export type WorkedExercise = { primaryMuscle?: Muscle | null; secondaryMuscles?: readonly Muscle[]; primaryDetail?: readonly string[]; secondaryDetail?: readonly string[] };
/** ¿Se sabe qué trabaja? Con el detalle del catálogo basta, aunque no tenga grupo (aductores, tibial, cuello). */
export const hasMuscles = (e: WorkedExercise) => Boolean(e.primaryMuscle || e.primaryDetail?.length);

const ORDER: MuscleKey[] = [...new Set<MuscleKey>([...MUSCLES, ...MUSCLE_UNITS])];
/** Todos los músculos de varios ejercicios: principal si lo es en alguno; secundario, si solo apoya. */
export function mergeWorked(list: WorkedExercise[]): Worked {
  const known = list.filter(hasMuscles);
  // El detalle, si lo hay, sustituye a los grupos: «dorsales y trapecio» dice más que «espalda»
  const primary = new Set<MuscleKey>(known.flatMap((e) => (e.primaryDetail?.length ? e.primaryDetail.filter(isUnit) : e.primaryMuscle ? [e.primaryMuscle] : [])));
  const secondary = new Set<MuscleKey>(known.flatMap((e): readonly MuscleKey[] => (e.primaryDetail?.length ? (e.secondaryDetail ?? []).filter(isUnit) : (e.secondaryMuscles ?? []))));
  const inGroup = (m: MuscleKey, set: Set<MuscleKey>) => m !== "BACK" && set.has("BACK") && unitsOf("BACK").includes(m as MuscleUnit);
  const first = ORDER.filter((m) => primary.has(m) && !inGroup(m, primary));
  return { primary: first, secondary: ORDER.filter((m) => secondary.has(m) && !primary.has(m) && !inGroup(m, primary) && !inGroup(m, secondary)) };
}

export const muscleNames = (list: readonly MuscleKey[]) => list.map(muscleKeyLabel).join(", ");
/** «Principales: pecho. Secundarios: tríceps.» para el nombre accesible de la figura. */
export function workedText(w: Worked): string {
  const parts = (["primary", "secondary"] as const).filter((r) => w[r].length).map((r) => `${ROLE_LABEL[r]}: ${muscleNames(w[r]).toLowerCase()}`);
  return parts.length ? `${parts.join(". ")}.` : "Sin músculos asignados.";
}
