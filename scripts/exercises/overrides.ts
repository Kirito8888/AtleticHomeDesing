// v3.29 F4 · Lo revisado a mano del catálogo: nombres que no sonaban naturales, cargas que los datos no dejan claras y alias.
// La clave es el id del catálogo de origen. Las equivalencias con los ejercicios que ya había: `prisma/catalog/base.ts`.

export const NAMES: Record<string, string> = {
  "31": "Arrancada de potencia desde colgado con barra",
  "285": "Cargada desde colgado",
  "286": "Cargada de potencia desde colgado",
  "291": "Press de gemelos en prensa horizontal",
  "331": "Cargada de potencia desde colgado bajo las rodillas",
  "441": "Multisaltos diagonales",
  "549": "Jalón ligero con brazos rectos en polea con cuerda",
  "565": "El mejor estiramiento del mundo (World's greatest stretch)",
  "579": "Caminata del oso",
  "701": "Extensión de gemelos en máquina horizontal",
  "702": "Elevación lateral sentado en máquina con almohadillas en los brazos",
  "712": "Skipping A de bajo impacto",
  "715": "Abducción de cadera sentado en banco con banda elástica",
  "724": "Jalón al pecho en polea con giro de muñeca a supino",
  "782": "Dominadas tipo máquina de escribir",
  "792": "Jumping jack sin salto (step jack)",
  "822": "Lanzamiento de balón medicinal por encima de la cabeza contra la pared",
  "824": "Isométrico en W boca abajo (retracción y rotación externa)",
  "834": "Saltos pogo a dos piernas o a una",
};

/** Cómo se llama en el gimnasio a secas: sirve al buscador y al dictado. */
export const ALIASES: Record<string, string[]> = {
  "19": ["banca", "press de banca"],
  "24": ["peso muerto"],
  "38": ["sentadilla", "sentadilla trasera"],
  "197": ["dominada"],
  "223": ["rumano"],
};

/** Se cuelga o se apoya el cuerpo en una barra fija: la barra no es la carga. */
export const BODYWEIGHT_ON_BAR = ["152", "324", "681", "719", "720"];

/**
 * Con barra, pero sin que valga «mi barra y mis discos por lado»: landmine (se carga un extremo), barra hexagonal y
 * barra Z (pesan otra cosa). Se guardan como «otra carga» para no proponer discos que darían un peso falso.
 */
export const OTHER_BAR = ["145", "146", "177", "302", "318", "352", "395", "396", "432", "478", "532", "554", "606", "781"];

/** Levantas el cuerpo entero: el peso corporal cuenta en el tonelaje, como ya hacían «Dominadas» y «Fondos en paralelas». */
export const BODYWEIGHT_FACTOR: Record<string, number> = { "85": 1, "197": 1, "323": 1, "402": 1, "406": 1, "504": 1, "686": 1, "714": 1, "727": 1, "756": 1, "782": 1, "195": 0.9, "755": 0.9, "778": 0.9, "787": 0.9 };

/** Halterofilia y sus parciales con velocidad. */
export const OLYMPIC = ["21", "29", "31", "35", "129", "285", "286", "287", "331", "332", "375", "376", "378", "429", "455", "690", "713", "747", "763"];
/** Empujes que el patrón de origen no separa en horizontal y vertical y el músculo principal engaña. */
export const VERTICAL_PUSH = ["44", "182", "195", "455", "619", "709", "755", "778", "787"];
/** Tirones hacia abajo o hacia arriba. */
export const VERTICAL_PULL = /pull-?\s?up|chin|pulldown|high pull|upright row|flexed-arm hang|towel hang/i;
