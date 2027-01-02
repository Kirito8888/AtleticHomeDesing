// v3.29 · Nombres en español de las estructuras de la figura y grupos con los que se buscan. Puro.

export type FigureGroup = { key: string; label: string; members: Record<string, string> };

/** Por grupo: id sin lado → nombre. Cada estructura está en un solo grupo (`names.test.ts` comprueba que no falta ninguna). */
export const FIGURE_GROUPS: FigureGroup[] = [
  { key: "chest", label: "Pecho", members: { pectoralis_major_clavicular: "Pectoral mayor, parte alta", pectoralis_major_sternocostal: "Pectoral mayor, parte media", pectoralis_major_abdominal: "Pectoral mayor, parte baja", pectoralis_minor: "Pectoral menor" } },
  { key: "shoulders", label: "Hombros", members: { deltoid_anterior: "Deltoides anterior", deltoid_lateral: "Deltoides lateral", deltoid_posterior: "Deltoides posterior" } },
  { key: "rotator_cuff", label: "Manguito rotador", members: { supraspinatus: "Supraespinoso", infraspinatus: "Infraespinoso", teres_minor: "Redondo menor", subscapularis: "Subescapular" } },
  { key: "traps", label: "Trapecio", members: { trapezius_upper: "Trapecio superior", trapezius_middle: "Trapecio medio", trapezius_lower: "Trapecio inferior" } },
  { key: "lats", label: "Dorsales", members: { latissimus_dorsi: "Dorsal ancho" } },
  { key: "upper_back", label: "Espalda alta", members: { rhomboids: "Romboides", teres_major: "Redondo mayor" } },
  { key: "lower_back", label: "Zona lumbar", members: { erector_spinae: "Erectores de la columna", deep_spinal_muscles: "Multífidos", serratus_posterior_inferior: "Serrato posterior inferior" } },
  { key: "serratus", label: "Serrato", members: { serratus_anterior: "Serrato anterior", intercostals: "Intercostales" } },
  { key: "biceps", label: "Bíceps", members: { biceps_brachii_long: "Bíceps, cabeza larga", biceps_brachii_short: "Bíceps, cabeza corta", brachialis: "Braquial", coracobrachialis: "Coracobraquial" } },
  { key: "triceps", label: "Tríceps", members: { triceps_long: "Tríceps, cabeza larga", triceps_lateral: "Tríceps, cabeza lateral", triceps_medial: "Tríceps, cabeza medial", anconeus: "Ancóneo" } },
  {
    key: "forearms",
    label: "Antebrazos",
    members: {
      brachioradialis: "Braquiorradial",
      pronator_teres: "Pronador redondo",
      pronator_quadratus: "Pronador cuadrado",
      supinator: "Supinador",
      flexor_carpi_radialis: "Flexor radial del carpo",
      flexor_carpi_ulnaris: "Flexor cubital del carpo",
      palmaris_longus: "Palmar largo",
      flexor_digitorum_superficialis: "Flexor superficial de los dedos",
      flexor_digitorum_profundus: "Flexor profundo de los dedos",
      flexor_pollicis_longus: "Flexor largo del pulgar",
      extensor_carpi_radialis_longus: "Extensor radial largo del carpo",
      extensor_carpi_radialis_brevis: "Extensor radial corto del carpo",
      extensor_carpi_ulnaris: "Extensor cubital del carpo",
      extensor_digitorum: "Extensor de los dedos",
      thumb_extensors: "Abductor y extensores del pulgar",
    },
  },
  { key: "abs", label: "Abdominales", members: { rectus_abdominis: "Recto del abdomen", external_oblique: "Oblicuo externo", internal_oblique: "Oblicuo interno" } },
  { key: "deep_core", label: "Core profundo", members: { transversus_abdominis: "Transverso del abdomen", quadratus_lumborum: "Cuadrado lumbar", pelvic_floor: "Suelo pélvico" } },
  { key: "glutes", label: "Glúteos", members: { gluteus_maximus: "Glúteo mayor", gluteus_medius: "Glúteo medio", gluteus_minimus: "Glúteo menor" } },
  { key: "hip", label: "Cadera", members: { tensor_fasciae_latae: "Tensor de la fascia lata", iliacus: "Ilíaco", psoas_major: "Psoas mayor", sartorius: "Sartorio", piriformis: "Piramidal", deep_hip_rotators: "Rotadores profundos de la cadera" } },
  { key: "adductors", label: "Aductores", members: { adductor_longus: "Aductor largo", adductor_brevis: "Aductor corto", adductor_magnus: "Aductor mayor", gracilis: "Grácil", pectineus: "Pectíneo" } },
  { key: "quads", label: "Cuádriceps", members: { rectus_femoris: "Recto femoral", vastus_lateralis: "Vasto lateral", vastus_medialis: "Vasto medial", vastus_intermedius: "Vasto intermedio" } },
  { key: "hamstrings", label: "Isquios", members: { biceps_femoris_long: "Bíceps femoral, cabeza larga", biceps_femoris_short: "Bíceps femoral, cabeza corta", semitendinosus: "Semitendinoso", semimembranosus: "Semimembranoso" } },
  { key: "calves", label: "Gemelos", members: { gastrocnemius_medial: "Gemelo interno", gastrocnemius_lateral: "Gemelo externo", soleus: "Sóleo" } },
  {
    key: "lower_leg",
    label: "Tibial y peroneos",
    members: {
      tibialis_anterior: "Tibial anterior",
      tibialis_posterior: "Tibial posterior",
      extensor_digitorum_longus: "Extensor largo de los dedos del pie",
      extensor_hallucis_longus: "Extensor largo del dedo gordo",
      flexor_digitorum_longus: "Flexor largo de los dedos del pie",
      flexor_hallucis_longus: "Flexor largo del dedo gordo",
      fibularis_longus: "Peroneo largo",
      fibularis_brevis: "Peroneo corto",
      popliteus: "Poplíteo",
    },
  },
  {
    key: "neck",
    label: "Cuello",
    members: {
      sternocleidomastoid: "Esternocleidomastoideo",
      scalenes: "Escalenos",
      levator_scapulae: "Elevador de la escápula",
      splenius: "Esplenios",
      semispinalis_capitis: "Semiespinoso de la cabeza",
      infrahyoid_muscles: "Músculos infrahioideos",
      suprahyoid_muscles: "Músculos suprahioideos",
      larynx: "Laringe y tráquea",
    },
  },
  {
    key: "hands",
    label: "Manos",
    members: {
      hand: "Mano",
      hand_bones: "Huesos de la mano",
      thenar_muscles: "Músculos tenares",
      hypothenar_muscles: "Músculos hipotenares",
      adductor_pollicis: "Aductor del pulgar",
      interossei_hand: "Interóseos de la mano",
      lumbricals_hand: "Lumbricales de la mano",
      flexor_retinaculum: "Retináculo flexor",
    },
  },
  {
    key: "feet",
    label: "Pies",
    members: {
      foot: "Pie",
      foot_bones: "Huesos del pie",
      abductor_hallucis: "Abductor del dedo gordo",
      adductor_hallucis: "Aductor del dedo gordo",
      flexor_hallucis_brevis: "Flexor corto del dedo gordo",
      extensor_hallucis_brevis: "Extensor corto del dedo gordo",
      flexor_digitorum_brevis: "Flexor corto de los dedos",
      extensor_digitorum_brevis: "Extensor corto de los dedos",
      little_toe_muscles: "Músculos del dedo pequeño",
      interossei_foot: "Interóseos y lumbricales del pie",
      quadratus_plantae: "Cuadrado plantar",
      long_plantar_ligament: "Ligamento plantar largo",
      plantar_aponeurosis: "Fascia plantar",
    },
  },
  { key: "tendons", label: "Tendones y fascias", members: { linea_alba: "Línea alba", thoracolumbar_fascia: "Fascia toracolumbar", iliotibial_tract: "Cintilla iliotibial", calcaneal_tendon: "Tendón de Aquiles", patellar_ligament: "Tendón rotuliano" } },
  {
    key: "bones",
    label: "Huesos",
    members: {
      head: "Cabeza",
      skull: "Cráneo",
      mandible: "Mandíbula",
      hyoid_bone: "Hioides",
      cervical_vertebrae: "Vértebras cervicales",
      thoracic_vertebrae: "Vértebras dorsales",
      lumbar_vertebrae: "Vértebras lumbares",
      intervertebral_discs: "Discos intervertebrales",
      ribs: "Costillas",
      costal_cartilage: "Cartílagos costales",
      sternum: "Esternón",
      clavicle: "Clavícula",
      scapula: "Escápula",
      humerus: "Húmero",
      radius: "Radio",
      ulna: "Cúbito",
      hip_bone: "Hueso coxal",
      sacrum: "Sacro",
      femur: "Fémur",
      patella: "Rótula",
      tibia: "Tibia",
      fibula: "Peroné",
    },
  },
];

const BY_BASE = new Map(FIGURE_GROUPS.flatMap((g) => Object.entries(g.members).map(([base, name]) => [base, { name, group: g }] as const)));

export type Side = "left" | "right" | null;
export function splitId(id: string): { base: string; side: Side } {
  const m = /^(.*)_([lr])$/.exec(id);
  return m ? { base: m[1], side: m[2] === "l" ? "left" : "right" } : { base: id, side: null };
}

export const structureName = (base: string): string | null => BY_BASE.get(base)?.name ?? null;
export const groupOf = (base: string): FigureGroup | null => BY_BASE.get(base)?.group ?? null;

/** «Vasto lateral (Cuádriceps), lado derecho». El lado es el de la persona, no el de quien mira. */
export function structureLabel(id: string): string {
  const { base, side } = splitId(id);
  const hit = BY_BASE.get(base);
  if (!hit) return "Zona sin nombre";
  const group = hit.group.key === "bones" || hit.group.key === "tendons" || hit.name.startsWith(hit.group.label) ? "" : ` (${hit.group.label.toLowerCase()})`;
  return `${hit.name}${group}${side ? `, lado ${side === "left" ? "izquierdo" : "derecho"}` : ""}`;
}

/** Ids con lado (los dos) de una lista de ids sin lado; los de la línea media se quedan igual. */
export const bothSides = (bases: readonly string[], known: ReadonlySet<string>): string[] => bases.flatMap((b) => (known.has(b) ? [b] : [`${b}_l`, `${b}_r`].filter((x) => known.has(x))));
