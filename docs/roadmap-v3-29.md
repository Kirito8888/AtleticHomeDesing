# v3.29 · Cuerpo 3D, catálogo de ejercicios y barra con discos

Encargo de David (02/01/2027). Una rama y un PR en borrador por fase, **encadenados**; fusiona David. Si la sesión se corta: leer este fichero y el estado de los PR, y seguir por la primera casilla sin marcar.

| Fase | Rama | PR | Base |
|---|---|---|---|
| F1 | `claude/v329-f1-figura` | #315 | `main` |
| F2 | `claude/v329-f2-musculos` | #316 | F1 |
| F3 | `claude/v329-f3-carga-lesiones` | #317 | F2 |
| F4 | `claude/v329-f4-catalogo` | #318 | F3 |
| F5 | `claude/v329-f5-buscador` | #319 | F4 |
| F6 | `claude/v329-f6-barra` | #320 | F5 |
| F7 | `claude/v329-f7-movimiento-cierre` | #321 | F6 |

**Puerta entre fases:** no se empieza la siguiente hasta que todos los jobs del último commit del PR estén en verde (saltado por «Cambios» vale; cancelado o pendiente, no). La CI corre en `pull_request` sin filtro de rama base: los PR encadenados también la pasan. Un arreglo en una fase anterior se lleva a las siguientes con `merge`.

## F1 · Motor de la figura
- [x] Script reproducible (`scripts/figure/build-figure.mts`): baja, verifica el sha256 y convierte
- [x] `BodyFigure`: girar, delante/detrás/lado, tocar y nombrar en español, hombre/mujer en prefs, completo al ampliar
- [x] Dibuja solo al cambiar; un contexto WebGL por página; se libera al salir; silueta 2D de respaldo
- [x] Ruta estática pública, copia sin red, créditos
- [x] En la ficha de ejercicio; `e2e:figura` (grupo `v3.29`)

## F2 · Músculos por ejercicio
- [x] Tabla `MuscleGroup` → estructuras, con tests
- [x] Ficha y registro de fuerza: principales, secundarios, leyenda y lista
- [x] Resumen de la sesión

## F3 · Carga y lesiones
- [x] Mapa de 7 y 28 días frente a la pauta (solo fuerza)
- [x] Lesiones sobre la figura, con lado, dolor y marcador en la articulación
- [x] Consentimiento, `FORBIDDEN` y permisos sin cambios

## F4 · Catálogo de ejercicios
- [x] Migración única de la versión (`20290801080000_v3_29_features`)
- [x] Importación idempotente en el `seed`, rápida (sin cambios, menos de 2 s)
- [x] Equivalencias revisadas a mano, mapa de músculos y equipos

## F5 · Buscador
- [x] Selector con buscador, filtros y recientes
- [x] Todos los usos de `exerciseOptions`, sin red, peso medido antes y después

## F6 · Barra con discos
- [x] `BarbellView` animado, con texto siempre visible
- [x] RM, tabla de RM, registro, plan del día y calentamiento

## F7 · Movimiento y cierre
- [x] Animaciones aparte y con botón: 6 de las 8 (ver decisiones)
- [x] Cierre completo de versión (3.29.0 propuesto)

## Decisiones
- **F1 · Ficheros `.glb` sin comprimir en el repo:** Next ya los manda con gzip (`model/gltf-binary` es comprimible), así que no hace falta `.gz` ni `DecompressionStream`. `e2e:figura` lo vigila. Tamaños: ligera 0,99 MB (0,61 con gzip); completa 5,07 MB (2,5).
- **F1 · El nombre del fichero lleva su huella** y se sirve `immutable`; el service worker guarda la figura y borra la versión anterior al llegar una nueva.
- **F1 · Tocar un músculo** se resuelve dibujando un píxel con el número de celda, no con rayos contra la malla: es exacto y cuesta lo mismo con el modelo completo.
- **F1 · Cuerpo de partida:** el del perfil si consta «mujer»; si no, hombre. Se cambia en «Más opciones de la figura».
- **F1 · Varias figuras en una página:** el 3D lo tiene una; las demás enseñan la silueta y «Ver en 3D».
- **F2 · Qué cuenta en la sesión:** los ejercicios con alguna serie que no sea de calentamiento ni descendente, como en las series de la semana. Principal en un ejercicio manda sobre secundario en otro.
- **F2 · La figura del registro y de la sesión va plegada** y no se baja hasta abrirla; la lista en texto está siempre a la vista. Sin red y sin copia, silueta 2D con los mismos colores.
- **F3 · 28 días se compara por su media semanal**, porque la pauta es por semana. Con pauta el color dice por debajo, dentro o por encima; sin ella, cuartos del músculo con más series, y se avisa de que no dice si es mucho o poco. «Cuerpo entero» no se reparte ni se pinta.
- **F3 · Molestias:** en Recuperación la figura va primero; en el registro de la sesión va primero la silueta (no baja nada y sirve sin red). Sin lado apuntado se pintan los dos. La espinilla no tiene zona propia en la app: al tocarla se dice y se remite a «Otra».
- **F3 · Entrenadora:** hoy no tiene ninguna pantalla con las lesiones y no se ha añadido.
- **F4 · 20 equivalencias** de los 32 ejercicios de siempre con el catálogo (`prisma/catalog/base.ts`): conservan id, nombre, músculos, patrón y carga, y ganan instrucciones, equipo, dificultad y alias. Los 12 restantes no tienen pareja segura y se quedan como estaban. Total: 861 globales.
- **F4 · Músculos:** nuestros grupos siguen igual (series semanales y pauta no cambian). El detalle del catálogo solo pinta la figura. Con varios principales, cuenta el primero con grupo y el resto como apoyo. Aductores, tibial y cuello no tienen grupo: se ven en la figura y no se suman a otro (19 ejercicios).
- **F4 · `BARBELL` solo con barra recta cargada por los dos lados:** landmine, barra hexagonal, barra Z y las que usan la barra de apoyo van aparte, para no proponer discos falsos.
- **F4 · Cardio, movilidad y estiramientos** van sin patrón de movimiento. Sin vídeos, imágenes ni vistas previas del origen.
- **F5 · El catálogo se baja una vez por versión** (`/api/training/exercises/catalog`, solo ejercicios globales), se guarda en el móvil y se busca allí: también sin red. La página solo lleva los propios, los usados y los de la sesión. Peso del HTML, antes y después: nueva sesión 334 → 92 KB, Mis RM 178 → 58 KB, Biblioteca 583 → 50 KB.
- **F5 · Orden:** nombre o alias exacto, recientes, propios y el resto. El filtro de músculo mira solo los principales. Un ejercicio propio se filtra por su grupo y por con qué se carga.
- **F5 · RM y plan siguen admitiendo texto libre:** elegir solo rellena el nombre.
- **F6 · Cuándo sale la barra:** solo si el ejercicio se reconoce (enlace, nombre o alias exactos) y se carga con barra. Por mano, nunca. En el registro, una serie con el mismo peso que la anterior lo dice en texto en vez de repetir el dibujo.
- **F6 · Si no sale exacto** se dibujan las dos opciones (un lado de cada una, para que los números se lean). En calentamiento y rampas también va un solo lado.
- **F6 · Ejemplo:** barra de 20 kg y discos estándar, rotulado en cada texto. «Poner los míos» abre el editor en el propio registro o en Mis RM, que ahora lo tiene.
- **F6 · Lo que ve la entrenadora no cambia:** en sus pantallas del plan no hay barras, porque serían los discos de otra persona.
- **F7 · Seis de ocho animaciones:** el pino del modelo es libre y el ejercicio del catálogo es contra una pared; la flexión lateral del catálogo va siempre con peso (mancuernas, polea o banco). Ningún ejercicio es ese mismo movimiento, así que no se usan y sus ficheros no se incluyen.
- **F7 · Nunca empieza solo**, tampoco con movimiento normal: hay que pulsar. Repite hasta «Parar»; a 30 fotogramas por segundo como mucho, y nada si no se ve.
- **El modelo ligero** termina en la 1.x del proyecto original: no subir a la 2.0 sin buscarle sustituto.
