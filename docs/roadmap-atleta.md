# Roadmap · Seguimiento del atleta (bloques AT1–AT14, v3.7–v3.10)

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> Plan del 11/12/2026, pedido por la usuaria. **No había borrador en el repo** (`docs/roadmap-atleta.md` no existía en
> ninguna rama): este documento sale de la lista de bloques del encargo, contrastada con el código. Cada sesión nueva lee
> este fichero, `docs/estado.md` y `CLAUDE.md`; los prompts listos para pegar están en
> [`docs/roadmap-atleta-prompts.md`](roadmap-atleta-prompts.md).
>
> Confianza: **[Seguro]** comprobado en el código citado · **[Probable]** inferencia sólida · **[Suponiendo]** hueco que
> rellena Claude y que la usuaria debe corregir aquí si no era eso.

## Lo incómodo primero
1. [Seguro] **Hoy las reglas sí tienen valor por defecto y se evalúan sin configurar.** `prefsSchema` (`src/lib/rules/prefs.ts`)
   trae `default()` en todos los umbrales (`feelingPainMax`, `throwCapRatio`, `squeezeMax`, `heelMax`, `throwMinHours`,
   `weightGainWeekKg`, `weightBlockKg`, `hrvDropPct`, `videoMinPct`, `monotonyMax`, `sleepDebtMaxH`…), y `evaluateRules`
   (`src/lib/rules/engine.ts`) los usa siempre. La regla nueva («sin configurar, no se evalúa») **cambia lo que ve hoy
   cualquier cuenta**: alguien dejará de recibir avisos que hoy recibe. La Puerta 0.2 decide cómo se migra.
2. [Seguro] **El código público ya contiene avisos ligados a zonas concretas y pautas con cifras fijas.** `evaluateRules`
   tiene textos de acción escritos a mano para `squeeze`, `squeeze-2`, `heel`, `elbow`, `throw-return`, `weight-up`,
   `weight-block`, `weight-min`, `fat`, `video-e` y `video-h`, y `RecoveryMetrics` tiene columnas de zona fijas
   (`squeezePain`, `heelPain`, `elbowSymptoms`). AT1 los convierte en reglas genéricas desactivables; las columnas no se
   borran (migraciones solo aditivas), se dejan de leer como «zona especial».
3. [Seguro] **El conteo de lanzamientos hoy no puede saber qué es calentamiento.** «El calentamiento no cuenta» no es una
   regla: es que `TechnicalAttempt` no tiene campo para marcarlo (ni aproximación, ni implemento por intento). AT3 necesita
   esquema.
4. [Probable] **Es mucho:** 14 bloques, partidos en 17 sesiones + 4 cierres. Si solo da tiempo a parte, el orden mínimo útil
   es **AT1 → AT3 → AT2 → AT5 → AT6** (7–8 sesiones).
5. [Seguro] **Todo lo de dolor y síntomas es salud (art. 9).** Va con el ámbito `RECOVERY` + consentimiento `COACH_RECOVERY`
   (`lib/coach/recovery-consent.ts`), fuera de la IA (`recovery-redact`), del informe y del `.ics`. Hoy los avisos de reglas
   llegan al panel del club (`rulesTodayMany` en `rules-service.ts`): AT1 tiene que filtrar por ámbito, no solo copiar.
6. [Seguro] **Congelar cuesta:** mientras dure v3.7–v3.9 no entra nada nuevo de Finanzas, Estudio, Clubes, Nutrición
   profesional ni E4–E10 (Puerta 0.1). E11 no se congela: sigue siendo obligatorio antes de cargar fichas reales.

## Qué hay hoy (comprobado; no se rehace, se reutiliza)
| Pieza | Qué hace hoy | Dónde | Confianza |
|---|---|---|---|
| Motor de avisos | Puro. Avisos fijos por id con umbrales de `Prefs`; textos de acción escritos en el código, no editables ni desactivables uno a uno | `src/lib/rules/engine.ts` `evaluateRules` | [Seguro] |
| Umbrales | Zod con `default()` en todos; se editan en Ajustes → «Mis reglas» (`components/settings/rules-form.tsx`) | `src/lib/rules/prefs.ts` `prefsSchema` | [Seguro] |
| Tope semanal de lanzamientos | `throwCap`: `throwCapRatio` × media de las 4 semanas previas; `null` si menos de 3 de ellas con lanzamientos. Semana = lunes de `weekOf` sobre el día ISO | `engine.ts` `weeklyThrows`, `throwCap`, `weekOf` | [Seguro] |
| Semana L-D en Madrid | `weekOf` calcula en UTC, pero recibe días ya «de Madrid» (`toIsoDay` de columnas `@db.Date`): el lunes sale bien | `engine.ts`, `rules-service.ts` | [Probable] |
| Conteo de lanzamientos | Por sesión COMPLETED de prueba de lanzamiento (`THROW_EVENTS`, sin Strava): nº de intentos anotados; si es competición sin intentos, `COMPETITION_THROWS = 6`; **un entreno sin intentos anotados cuenta 0** | `src/lib/rules/rules-service.ts` `loadRuleInputsMany` | [Seguro] |
| Constante duplicada | `COMPETITION_THROWS = 6` también en el desgaste del material; y se reutiliza para saltos de competición | `src/lib/training/equipment-service.ts`; `rules-service.ts` (`trackLoads`) | [Seguro] |
| Calentamiento | No existe como dato: `TechnicalAttempt` tiene marca, nulo, viento, altura, apoyos, nota y vídeo; ni `isWarmup`, ni tipo (aproximación/completo), ni implemento por intento (el implemento es de la sesión: `TechnicalSession.implementWeightG`) | `prisma/schema.prisma` `TechnicalAttempt`, `TechnicalSession` | [Seguro] |
| Síntomas de una zona | `RecoveryMetrics.elbowSymptoms Boolean?`; dolor 0-10 solo en dos columnas fijas (`squeezePain`, `heelPain`) y `doms` 0-10 general | `schema.prisma` `RecoveryMetrics` | [Seguro] |
| Dolor por zona al cerrar la sesión | **Sí existe** (corrige el borrador): `TrainingSession.feelings` = lista de `{ area, side, pain }` con `area` del enum fijo `BodyArea` y `pain` **1-10** (no 0-10). Avisa si `pain > feelingPainMax` en los últimos 3 días. No hay dolor «a la hora» ni «al día siguiente», ni zonas propias | `src/lib/training/schemas.ts` `feelingSchema`; `engine.ts` (`feeling-*`) | [Seguro] |
| Vuelta tras lesión | **(AT2 hecho)** `ReturnProtocol.phases` = `[{ name, maxPain, criteria[{text, done}], throwCap?, intensityMax?, advanceAfter?, since? }]`; fase actual = columna `current`, que solo cambia con «Aceptar»; `returnStep` propone subir/repetir/bajar/bloqueado (borrador en «Hoy» y Recuperación); los topes de la fase mandan sobre los de AT3; `defaultProtocol` sin cifras | `src/lib/recovery/return-protocol.ts`, `return-step.ts`, `return-step-service.ts`; `components/recovery/return-step-card.tsx` | [Seguro] |
| Autorregulación | `suggestKg`: con la 1.ª serie efectiva (RIR o velocidad + perfil carga-velocidad) propone kg para las series **que quedan de esa sesión**, limitado a ±`autoregMaxPct` y redondeado al paso; se aplica con «Usar» (`StrengthSet.suggestedKg`). No cambia el plan, la RM ni sesiones futuras | `src/lib/training/autoreg.ts` | [Seguro] |
| Tabla de RM | `findRm`/alias, `%RM → kg` (`loadToKg`), `testDecision` (Epley; cambia la RM solo si difiere ≥ `rmTestThreshold`), `apreAdjust` (APRE 3/6/10). `roundTo` con modo `nearest` (defecto) o `down` (`prefs.rmRound`, AT4); semanas de test en `prefs.rmTestWeeks` | `src/lib/training/rm.ts`, `rm-service.ts` | [Seguro] |
| Prescripción | Tabla con citas (ACSM, Schoenfeld…) para el generador de rutinas por objetivo y nivel; no usa datos personales | `src/lib/training/prescription.ts` | [Seguro] |
| Plan frente a hecho | Por ejercicio: series, reps, kg medios y tonelaje (sin calentamiento) + kg sugeridos aceptados + **RIR plan/hecho (AT4)** | `src/lib/training/plan-vs-done.ts`, `plan-vs-done-service.ts` | [Seguro] |
| Importar el plan (PDF) | `parsePlanPdf` exige la cabecera `MESO_RE` («M\d{1,2} · nombre · dd/mm – dd/mm/aaaa»); sin ella devuelve `null` | `src/lib/planning/plan-import/parse.ts` | [Seguro] |
| Importar el plan (otros) | **Corrige el borrador:** el Word va por otro formato («Mesociclo N», «Inicio: dd/mm/aaaa»; `parseDocBlocks`), hay plan manual sin fichero (`manual-plan.ts`) y la reimportación ya guarda `PlanMeso.version` y compara cada día por su huella (`previewPlanImport`) | `plan-import/docx.ts`, `planning/manual-plan.ts`, `plan-import/service.ts` | [Seguro] |
| Medidas | `BodyMeasure.data` (JSON con perímetros y pliegues) **en claro**; el ISAK sí va cifrado (`lib/health/isak*`). Fotos: solo `InjuryPhoto`, no hay fotos de progreso | `schema.prisma` | [Seguro] |
| Avisos push | `lib/push/*` con horas de silencio (`quiet.ts`) y bandeja; `NotificationLog` para «una vez» | `src/lib/push/` | [Seguro] |
| `npm audit` | Ya en la CI: `npm audit --omit=dev --audit-level=high` | `.github/workflows/ci.yml` | [Seguro] |
| Carpeta `private/` | **No está en `.gitignore`**: lo añade AT1b | `.gitignore` | [Seguro] |

## Reglas del documento (valen para todos los bloques)
- **El repo es público:** ni cifras personales, ni zonas de lesión propias, ni umbrales de la usuaria, en código, tests,
  docs, commits o PR. Ejemplos y fixtures con datos **sintéticos** y zonas inventadas («Zona A»).
- **Las reglas no tienen valor por defecto:** una regla sin configurar no se evalúa (ni avisa ni bloquea). Las plantillas
  que se ofrezcan llegan **desactivadas y vacías** (sin número), para rellenar.
- **Los valores personales** viven en Ajustes (BD) o en un JSON en `private/` (ignorado por git) que se importa desde
  Ajustes; el servidor nunca lee `private/`.
- **Propuesta + «Aceptar»:** nada cambia el plan, la RM, las kcal ni la fase de vuelta sin que la usuaria lo acepte.
- **Salud:** dolor, síntomas, VFC, perímetros, pliegues y fotos siguen las reglas de `CLAUDE.md` (cifrado cuando es art. 9,
  `RECOVERY` + `COACH_RECOVERY` para la entrenadora, nunca a la IA, al informe ni al `.ics`; `lib/ai/**` no importa lo nuevo:
  `architecture.test.ts`).
- **Una migración por versión**, con nombre que ordene después de `20280103080000_v3_6_2_repair`: v3.7
  `20280201080000_v3_7_features`, v3.8 `20280301080000_v3_8_features`, v3.9 `20280401080000_v3_9_features` (solo si AT9-11
  la necesitan); v3.10 sin migración. **Comprobada con BD vacía** (`prisma migrate deploy` + diff contra `schema.prisma`) y
  con `snapshot.sh --before …` + `test-migration.sh`. **Una migración ya desplegada en el servidor no se amplía nunca**
  (lección de v3.6.1/v3.6.2): antes de regenerar, preguntar a la usuaria si desplegó a mitad de versión; si sí, lo que
  falta va en una migración nueva con `IF NOT EXISTS`.
- **Congelado hasta cerrar v3.9 — terminado el 17/12/2026 con el cierre de v3.9** (Puerta 0.1): funciones nuevas de Finanzas, Estudio, Clubes, Nutrición
  profesional y E4–E10. Arreglos y seguridad sí. **E11 sigue siendo obligatorio antes de cargar fichas reales.**

## Puerta 0 · decisiones de la usuaria (antes de AT1)
**Resuelta el 11/12/2026: la usuaria aprueba las siete decisiones tal como están propuestas en la tabla** (0.1 expresamente; 0.2–0.7 con «Sí» a la lista). **0.2:** vale la propuesta original (solo se migran los umbrales cambiados a mano). Queda como alternativa no elegida: dejar el resto como reglas desactivadas pero visibles, con un contador «N reglas sin activar»; reabrir si AT1a muestra que se pierden avisos sin notarlo.
| # | Decisión | Valor por defecto propuesto | Bloquea | Confianza |
|---|---|---|---|---|
| 0.1 | Congelar Finanzas, Estudio, Clubes, Nutrición profesional y E4–E10 hasta cerrar v3.9 | **Sí.** E11 no se congela | Todo | [Suponiendo] |
| 0.2 | Qué pasa con los umbrales de hoy al quitar los valores por defecto | Migración de datos en AT1a: **solo los umbrales que la usuaria cambió a mano** (distintos del valor por defecto actual) se convierten en reglas activas; el resto no se crea. «Hoy» avisa una vez: «Tus avisos ahora son reglas: revisa Mis reglas» | AT1a | [Suponiendo] |
| 0.3 | Columnas de zona fija (`squeezePain`, `heelPain`, `elbowSymptoms`) | Se conservan (no se borra nada) y AT5 las muestra como zonas genéricas importadas; lo nuevo se anota en zonas propias | AT1a, AT5 | [Probable] |
| 0.4 | Quién ve los avisos de reglas | Entrenadora y club como hoy, pero **solo el título del aviso, nunca el umbral**, y los avisos de dolor o síntomas solo con `RECOVERY` + `COACH_RECOVERY` | AT1a | [Probable] |
| 0.5 | Fotos de progreso | Cifradas, solo la dueña, nunca a la entrenadora en v3.8, fuera de la exportación salvo `sensitive=1`; tamaño máximo y nº de fotos por domingo en Ajustes | AT7a | [Suponiendo] |
| 0.6 | JSON personal | `private/reglas.json` (y `private/*.json` en `.gitignore`), con el mismo formato que «Exportar reglas»; se sube desde Ajustes → Mis reglas | AT1b | [Suponiendo] |
| 0.7 | Qué cuenta como lanzamiento (valor de partida de AT3) | **Ninguno**: sin configurar, el tope de AT3 no se evalúa; la usuaria marca qué tipos cuentan (completo, aproximación, calentamiento, implemento) | AT3 | [Suponiendo] |

## Bloques
Para cada bloque: typecheck, lint, tests de lo tocado y su E2E (390 px, axe en claro, oscuro y `.hc`). Commit y push.
Actualizar `docs/estado.md`, `CLAUDE.md` (regla fija si el bloque la crea), `doctor.sh` si hay rutas nuevas y la casilla
de este fichero. **Ses.** = sesiones estimadas [Probable].

### v3.7 · Reglas, lanzamientos y fuerza (migración `20280201080000_v3_7_features`, la crea AT1a)

- [x] **AT1a · Motor de reglas configurable (esquema; Opus).** Hecho el 12/12/2026 (ver `docs/estado-historico.md`).
  | | |
  |---|---|
  | Tareas | 1) Tabla `AthleteRule` (por usuaria: `key`, `kind`, `enabled`, `params` JSON validado con zod por tipo, `message` propio opcional) y catálogo de **tipos** de regla en código (`lib/rules/catalog.ts`: umbral de dolor por zona, síntoma sí/no, tope de lanzamientos, horas entre sesiones, peso, VFC, monotonía, sueño, vídeo…) **sin valores**. 2) `evaluateRules` pasa a recorrer las reglas activas: cada aviso fijo de hoy (`squeeze*`, `heel`, `elbow`, `feeling-*`, `weight-*`, `fat`, `hrv*`, `throw-*`, `fast-cap`, `jump-cap`, `km-ramp`, `monotony`, `sleep-debt`, `video-*`) es un tipo; **los textos de acción con zonas o cifras salen del código** (texto genérico + `message` propio). 3) Migración de datos según la Puerta 0.2 y quitar `default()` de los umbrales en `prefs.ts` (los campos pasan a `nullable`; `null` = sin regla). 4) `rulesTodayMany` filtra por ámbito (Puerta 0.4) |
  | BD | Crea la migración v3.7: `AthleteRule` (+ índice `userId`); script de datos idempotente en `prisma/data-migrations/` |
  | Ses. | 2 |
  | Pruebas | Unitarios del evaluador (regla desactivada = sin aviso; sin regla = sin aviso; cada tipo con datos sintéticos); `rules.int.test.ts` adaptado; migración de datos sobre una cuenta con umbrales cambiados y otra sin cambiar; `architecture.test.ts` (nada personal en `catalog.ts`: test que falla si un tipo trae número por defecto) |
  | Terminado = | Con una cuenta nueva no sale **ningún** aviso de reglas; al crear y activar una regla sintética sale; al desactivarla desaparece; una cuenta con un umbral cambiado conserva su aviso tras migrar; la entrenadora sin `COACH_RECOVERY` no ve avisos de dolor |

- [x] **AT1b · Ajustes → Mis reglas (UI, importar/exportar JSON).** Hecho el 12/12/2026 (ver `docs/estado-historico.md`).
  | | |
  |---|---|
  | Tareas | 1) Página «Mis reglas»: lista con interruptor, editar parámetros y mensaje, añadir desde el catálogo (vacía). 2) Exportar todas a JSON versionado (`{ format: "atlenza-rules", version: 1, rules: [...] }`) e importar con vista previa (nuevas, cambiadas, inválidas) + «Aceptar». 3) `private/` en `.gitignore` y `docs/formato-reglas-json.md` con un ejemplo sintético. 4) Retirar del formulario antiguo (`rules-form.tsx`) los umbrales que ya son reglas |
  | BD | Ninguna |
  | Ses. | 1 |
  | Pruebas | Esquema de importación (rechaza claves desconocidas, rangos imposibles); ida y vuelta exportar → importar = mismas reglas; otra cuenta 404; E2E nueva `e2e:reglas` (390 px) |
  | Terminado = | En 390 px creo una regla, la desactivo, exporto, borro y reimporto el JSON y vuelvo a tenerla igual; un JSON con un campo de otra versión se rechaza con un mensaje claro |

- [x] **AT3 · Conteo real de lanzamientos (esquema; Opus).** Hecho el 12/12/2026 (ver `docs/estado-historico.md`).
  | | |
  |---|---|
  | Tareas | 1) `TechnicalAttempt.kind` (completo, aproximación, desde parado, calentamiento…) e `implementWeightG` por intento (opcional; si falta, el de la sesión), más un recuento rápido por tipo en la sesión para quien no anota intento a intento. 2) Una sola función `countThrows(session, prefs)` (pura) que sustituye a las dos `COMPETITION_THROWS` (`rules-service.ts`, `equipment-service.ts`) y aplica **qué cuenta** según la configuración (Puerta 0.7; sin configurar = no hay tope). 3) Tope por sesión y semanal como reglas de AT1 (tipo `throw-cap-session`, `throw-cap-week`), semana lunes-domingo con el día de `Europe/Madrid` (test en el cambio de hora). 4) Vista semanal (`throwWeeks`) con el desglose por tipo |
  | BD | Amplía la migración v3.7 (solo si no se ha desplegado; si sí, migración nueva): columnas opcionales en `TechnicalAttempt` y recuento por tipo en `TechnicalSession` |
  | Ses. | 2 |
  | Pruebas | `countThrows` con todas las combinaciones (calentamiento contado/no, implemento distinto, competición sin intentos); semana que cruza el cambio de hora; desgaste del material sigue igual con los datos antiguos; E2E nueva `e2e:lanzamientos` |
  | Terminado = | Anoto una sesión con calentamiento, aproximaciones y completos; con «el calentamiento no cuenta» el total semanal no lo suma, al cambiarlo sí; el aviso de tope sale en la sesión que lo supera; los datos antiguos dan el mismo total que hoy |

- [x] **AT2 · Vuelta por escalones y escalada** (hecho 13/12/2026).
  | | |
  |---|---|
  | Tareas | 1) `ReturnProtocol.phases[]` gana `throwCap` (sesión y semana, usando `countThrows` de AT3), `intensityMax` (texto o % de la sesión) y `advanceAfter` (N sesiones sin dolor por encima de `maxPain`), todos opcionales y sin valor por defecto; la plantilla genérica (`defaultProtocol`) queda sin cifras de carga. 2) Evaluador puro `returnStep(phases, current, history)` → `advance` / `repeat` / `step-down` / `blocked` (criterios sin marcar o dolor por encima), con el motivo. 3) La propuesta sale en «Hoy» y en Recuperación como borrador: **solo «Aceptar» cambia `current`**. 4) Mientras hay protocolo activo, sus topes mandan sobre los de AT3 |
  | BD | Ninguna (el JSON de `phases` es retrocompatible: campos nuevos opcionales) |
  | Ses. | 1–2 |
  | Pruebas | `returnStep` con historiales sintéticos (sube, repite, baja, bloqueado); fases antiguas sin campos nuevos siguen funcionando; la entrenadora con `RECOVERY` + `COACH_RECOVERY` ve la fase, sin ellos 403; E2E nueva `e2e:vuelta` |
  | Terminado = | Con un protocolo sintético de 3 fases, tras N sesiones sin dolor me propone subir; con dolor por encima me propone repetir o bajar; con un criterio sin marcar dice «bloqueado: falta X»; nada cambia hasta «Aceptar» |

- [x] **AT4 · Fuerza: RIR y reglas de la RM.** *(hecho 13/12/2026, sin migración; ver `docs/estado-historico.md`)*
  | | |
  |---|---|
  | Tareas | 1) `plan-vs-done.ts` compara RIR planificado y real por ejercicio (media de las series efectivas). 2) Regla de AT1 `rir-deviation` (desviación, nº de sesiones seguidas) → **sugerencia de kg para la próxima sesión** de ese ejercicio, como borrador (nunca toca la RM ni el plan). 3) Reglas de la RM configurables: semanas de test (marcadas en el plan o en Ajustes), umbral de cambio (hoy `rmTestThreshold`) y **modo de redondeo** (`nearest` hoy, `down` nuevo) en `roundTo`/`loadToKg`. 4) Texto de «por qué» en cada sugerencia |
  | BD | Ninguna (prefs) |
  | Ses. | 1 |
  | Pruebas | `planVsDone` con RIR; `roundTo` en los dos modos (con `perHand`); sugerencia solo tras N sesiones; `suggestKg` sin cambios; E2E `e2e:v16` (autorregulación) en verde + caso nuevo en `e2e:lanzamientos` o suite propia `e2e:fuerza` |
  | Terminado = | Con dos sesiones sintéticas a RIR más bajo del pedido, la próxima sesión propone menos kg con el motivo; con redondeo «hacia abajo» los kg del %RM nunca pasan del cálculo exacto; la RM solo cambia al aceptar un test |

- [x] **Cierre v3.7 (13/12/2026, propuesta 3.7.0).** `e2e.sh all` (+ `e2e:reglas`, `e2e:lanzamientos`, `e2e:vuelta`, `e2e:fuerza` en la lista), migración sobre BD vacía y con `snapshot.sh --before 20280201080000_v3_7_features`, Semgrep, licencias, CHANGELOG, guía, `docs/migracion-v3-6-a-v3-7.md`, `doctor.sh` (`EXPECTED_MIGRATION`, rutas), PR.

### v3.8 · Controles diarios (migración `20280301080000_v3_8_features`, la crea AT5)

- [x] **AT5 · Control de la mañana (esquema; Opus).** Hecho el 13/12/2026 (ver `docs/estado-historico.md`).
  | | |
  |---|---|
  | Tareas | 1) Zonas propias de la usuaria (`BodyZone`: nombre cifrado, lado; máx. 20) y anotación por día (`MorningCheck`, **cifrada**: dolor 0-10 por zona, síntomas sí/no propios, nota). 2) Controles periódicos configurables (qué se pregunta y qué días: p. ej. «solo lunes»), sin valores por defecto; lo antiguo (`squeezePain`, `heelPain`, `elbowSymptoms`) se muestra como zona importada (Puerta 0.3). 3) VFC por series: varias lecturas en la mañana → media, guardada en `hrvRmssdMs` (rMSSD; nunca en `hrvSdnnMs`). 4) Pantalla de < 30 s (todo en una vista, 1 toque por zona) que funciona sin red por la bandeja (`lib/offline/outbox.ts`, con `clientKey`) |
  | BD | Crea la migración v3.8 |
  | Ses. | 2 |
  | Pruebas | Cifrado (BD sin texto en claro), otra cuenta 404, entrenadora solo con `RECOVERY` + `COACH_RECOVERY`, sin red con dueña; las reglas de AT1 leen las zonas nuevas; E2E nueva `e2e:manana` (cronometra < 30 s con 3 zonas) |
  | Terminado = | A 390 px anoto 3 zonas, un síntoma y 3 lecturas de VFC en < 30 s, también sin red; una regla «zona X > n» de AT1 avisa con mi dato; nada sale a la IA ni al informe |

- [x] **AT6 · Cierre de sesión.** *(hecho 13/12/2026; amplía la migración v3.8 porque el servidor sigue en v3.7; ver `docs/estado-historico.md`)*
  | | |
  |---|---|
  | Tareas | 1) Al cerrar: dolor durante (zonas de AT5, 0-10; los `feelings` antiguos se leen igual), sRPE (`sessionRpe`), lanzamientos por tipo (AT3), vídeo contado y RIR real prerrellenado con lo planificado. 2) Dolor «a la hora» y «al día siguiente» con push (`lib/push`, respetando `quietHours`, una vez por sesión con `NotificationLog`) que abre una hoja de 1 toque. 3) Las reglas de AT1 y el escalón de AT2 usan estos tres momentos. 4) Sin red por la bandeja |
  | BD | Amplía la migración v3.8 (dolor por momento ligado a la sesión, cifrado) — mismo aviso de no ampliar si ya se desplegó |
  | Ses. | 2 |
  | Pruebas | Push una vez, en silencio se reintenta, otra cuenta no; RIR prerrellenado igual al plan; E2E nueva `e2e:cierre` |
  | Terminado = | Cierro una sesión en ≤ 5 toques con todo prerrellenado; a la hora y al día siguiente me llega el aviso y anoto el dolor en 1 toque; la regla de AT2 lo tiene en cuenta |

- [x] **AT7a · Domingo: medidas y fotos cifradas.** *(hecho 13/12/2026; amplía la migración v3.8 [Suponiendo: sigue sin desplegarse, como al cerrar AT6]; ver `docs/estado-historico.md`)*
  | | |
  |---|---|
  | Tareas | 1) Perímetros y suma de pliegues en un registro **cifrado** (los `BodyMeasure` en claro se migran a cifrado y se dejan de escribir en claro). 2) Fotos de progreso cifradas (Puerta 0.5), solo la dueña. 3) Vista del domingo: perímetros, suma de pliegues y tendencia (sin dato = null, nunca 0); el ISAK sigue aparte (`lib/health/isak*`). 4) Exportación solo con `sensitive=1` |
  | BD | Amplía la migración v3.8 |
  | Ses. | 1–2 |
  | Pruebas | BD sin valores en claro; otra cuenta y entrenadora 404; `architecture.test.ts` (`lib/ai/**` no lo importa); E2E nueva `e2e:domingo` |
  | Terminado = | Anoto perímetros, pliegues y una foto; en la BD nada está en claro; la tendencia los muestra; la exportación sin `sensitive=1` no los trae |

- [x] **AT7b · Ajuste de kcal por medidas y avisos de peso.** *(hecho 13/12/2026; sin migración; ver `docs/estado-historico.md`)*
  | | |
  |---|---|
  | Tareas | 1) Regla opcional de AT1 «ajuste por medidas» (cintura/suma de pliegues/peso) → borrador de cambio de kcal con **«Aceptar»**, dentro de los topes fijos de `goalOffset` (`lib/nutrition/expenditure.ts`) y de las barreras de `weight-goal.ts`. 2) Los avisos `weight-up`, `weight-block`, `weight-min`, `fat` son reglas desactivables (vienen de AT1a). 3) Menores y sin fecha de nacimiento: solo mantener |
  | BD | Ninguna |
  | Ses. | 1 |
  | Pruebas | Topes y menores; nada cambia sin «Aceptar»; `e2e:gasto` y `e2e:dietas` en verde + caso en `e2e:domingo` |
  | Terminado = | Con medidas sintéticas que lo justifican, aparece un borrador de kcal dentro de los topes; al aceptarlo cambia el objetivo; desactivo los avisos de peso y no vuelven |

- [x] **AT8 · «Hoy» del atleta en una sola pantalla.** *(hecho 14/12/2026; sin migración; ver `docs/estado-historico.md`)*
  | | |
  |---|---|
  | Tareas | 1) «Hoy» reúne: control de la mañana (AT5) si toca, sesión del día con su tope de lanzamientos y escalón (AT2/AT3), avisos de reglas activas, dolor pendiente de AT6 y kcal del día. 2) Una sola acción principal según el momento del día. 3) Sin datos de salud en lo que ve la entrenadora sin consentimiento |
  | BD | Ninguna |
  | Ses. | 1 |
  | Pruebas | `e2e:v30h` y `e2e:v30g` en verde; E2E nueva `e2e:hoy-atleta` (orden por momento del día, 1 botón relleno, `smallTargets` = 0) |
  | Terminado = | A 390 px, por la mañana veo primero el control; tras entrenar, el cierre pendiente; sin nada pendiente, la sesión del día; todo sin desplazar más de una pantalla |

- [x] **Cierre v3.8 (14/12/2026, propuesta 3.8.0).** Igual que v3.7 con `snapshot.sh --before 20280301080000_v3_8_features`, `docs/migracion-v3-7-a-v3-8.md` y las E2E nuevas en `e2e.sh all`. `TERMS_VERSION` si cambia el tratamiento (zonas y fotos).

### v3.9 · Plan, exportación y competiciones (migración `20280401080000_v3_9_features` solo si hace falta)

- [x] **AT9 · Importar el plan en JSON versionado (Opus).** Hecho el 16/12/2026, sin migración (ver `docs/estado-historico.md`).
  | | |
  |---|---|
  | Tareas | 1) `docs/formato-plan-json.md`: esquema versionado (`format`, `version`, mesociclo, semanas, días, bloques, filas con %RM o kg, topes de lanzamientos por sesión) con ejemplo sintético; zod en `lib/planning/plan-import/json.ts`. 2) Entra por el mismo camino que PDF y Word (`previewPlanImport` → `commitPlanImport`/`materialize`): vista previa, `PlanMeso.version` y diff por día con la huella que ya existe. 3) Kg recalculados con la RM actual (`loadToKg`) y aviso si cambian respecto a la versión anterior. 4) Errores con ruta del campo (`semanas[2].dias[0]…`) |
  | BD | Probablemente ninguna (`PlanMeso.version` ya existe); si hace falta, crea la migración v3.9 |
  | Ses. | 2 |
  | Pruebas | Fixture JSON sintético; reimportar la misma versión no cambia nada; una versión nueva solo cambia lo planificado (nunca lo hecho); `plan-import.int.test.ts`; E2E nueva `e2e:plan-json` |
  | Terminado = | Subo un JSON sintético, veo la vista previa con los kg calculados, lo acepto; subo la v2 y veo qué días cambian y qué kg suben o bajan antes de aceptar |

- [x] **AT10 · Exportar la semana en markdown y JSON.**
  | | |
  |---|---|
  | Tareas | 1) `GET /api/training/week/export?week=…&format=md|json` (solo la dueña): plan, hecho, lanzamientos por tipo, RIR, sRPE y avisos. 2) Dolor y medidas **solo con `sensitive=1`**. 3) `AUTHORSHIP_NOTICE` en los dos formatos (`export-notice.test.ts`). 4) El JSON con el mismo formato que AT9 para lo planificado (ida y vuelta) |
  | BD | Ninguna |
  | Ses. | 1 |
  | Pruebas | Ida y vuelta JSON → AT9; sin `sensitive=1` no sale salud; otra cuenta 404; `doctor.sh` (ruta en `PRIVATE_API`); caso en `e2e:plan-json` |
  | Terminado = | Descargo la semana en markdown legible y en JSON; el JSON se reimporta como plan sin pérdidas en lo planificado |

- [x] **AT11 · Competiciones con condición para participar.** (hecho 17/12/2026, sin migración: tipos `compete-pain|phase|criteria` de AT1; `e2e:competir`)
  | | |
  |---|---|
  | Tareas | 1) Una competición (sesión `isCompetition` o día marcado del plan) puede llevar condiciones: reglas de AT1 que deben cumplirse N días antes (dolor de zona ≤ x, fase de AT2 ≥ k, criterios marcados). 2) Estado «puedes / no todavía / falta dato» con el motivo, en «Hoy» y en la cuenta atrás (`planning/competition.ts`). 3) Nunca bloquea: avisa. 4) Sin valores por defecto |
  | BD | Probablemente ninguna (condiciones como reglas de AT1 con `scope` de competición); si no cabe, amplía la de v3.9 |
  | Ses. | 1 |
  | Pruebas | Evaluador puro con casos sintéticos; sin datos = «falta dato», nunca «puedes»; E2E nueva `e2e:competir` |
  | Terminado = | Con una competición sintética y una condición de dolor, el estado cambia de «no todavía» a «puedes» al anotar el control que la cumple |

- [x] **Cierre v3.9 (17/12/2026, propuesta 3.9.0, sin migración).** Como los anteriores; **fin del congelado** (Puerta 0.1) anotado en `docs/estado.md` y en `docs/roadmap-entrenadora.md`: E4–E10 vuelven a la cola; E11 sigue antes de fichas reales. Guía `docs/migracion-v3-8-a-v3-9.md`.

### v3.10 · Rendimiento y deuda (sin migración)

- [x] **AT12 · Medir rendimiento.** (17/12/2026: `scripts/dev/perf.sh`, informe `docs/rendimiento-v3-10.md`.) Tareas: 1) Medir TTFB y tiempo de carga de «Hoy», `/training`, `/recovery` y `/nutrition` a 390 px (script reproducible en `scripts/dev/`, como `docs/ttfb-v2-4.md`). 2) Consultas por página (`prisma` con log en desarrollo) y tamaño de JS por ruta. 3) Informe en `docs/rendimiento-v3-10.md` con los 5 peores. BD: ninguna. Ses.: 1. Pruebas: el script corre dos veces con resultados estables (± 10 %). Terminado = hay una tabla con cifras medidas y los 5 peores puntos con su causa probable.
- [x] **AT13 · Optimizar solo lo medido.** (17/12/2026: «Hoy» 123 → 96–99 sentencias SSR; zod fuera del JS de las cuatro páginas, −32–35 KB por la red; sin mejora de tiempo medible en el contenedor; prefetch y HTML de `/training` sin tocar. `docs/rendimiento-v3-10.md` § AT13.) Tareas: 1) Atacar solo los puntos de AT12 (índices, consultas N+1, `select`, carga diferida). 2) Volver a medir con el mismo script. BD: índices solo si AT12 lo pide (entonces es migración: decidir con la usuaria si va en un parche). Ses.: 1–2. Pruebas: mismas E2E de las páginas tocadas. Terminado = cada cambio tiene su antes/después en `docs/rendimiento-v3-10.md`; lo que no mejora se revierte.
- [x] **AT14 · Deuda.** (Hecho 18/12/2026; ver `docs/estado-historico.md`.) Tareas: 1) E2E por versión: `e2e.sh` con grupos `v3.7`, `v3.8`, `v3.9` además de `all`. 2) `npm audit`: ya está en la CI con `--omit=dev --audit-level=high` [Seguro]; decidir el moderado pendiente (`fast-xml-parser`) y documentar la política. 3) Convención de migraciones en `docs/arquitectura.md` (nombre, una por versión, nunca ampliar una desplegada, `IF NOT EXISTS`, prueba con BD vacía) y un test que falle si una migración cerrada cambia de hash. 4) Tests de PDF sin Chromium (`pdf-render`, `study-manual`, informe de nutrición): separar el HTML de la impresión y probarlo sin navegador; el render real queda en E2E. BD: ninguna. Ses.: 1–2. Terminado = `npx vitest run` pasa en un contenedor sin `CHROMIUM_PATH` y la convención está escrita y vigilada por un test.
- [x] **Cierre v3.10 (18/12/2026, propuesta 3.10.0, sin migración).** Como los anteriores; guía `docs/migracion-v3-9-a-v3-10.md`. **Roadmap AT1–AT14 terminado.**

## Orden y estimación
| Tramo | Bloques | Sesiones [Probable] |
|---|---|---|
| v3.7 | AT1a, AT1b, AT3, AT2, AT4 + cierre | 7–8 + 1 |
| v3.8 | AT5, AT6, AT7a, AT7b, AT8 + cierre | 7–8 + 1 |
| v3.9 | AT9, AT10, AT11 + cierre | 4 + 1 |
| v3.10 | AT12, AT13, AT14 + cierre | 3–5 + 1 |
| **Mínimo útil** | **AT1 (a+b) → AT3 → AT2 → AT5 → AT6** | 8–9 |

AT3 va antes que AT2 porque el tope por fase usa `countThrows`. AT5 antes que AT6 porque el cierre usa las zonas propias.

## Riesgos
- [Seguro] Quitar los valores por defecto cambia los avisos de cuentas ya en uso (Puerta 0.2).
- [Probable] Las E2E que hoy esperan avisos con los umbrales por defecto (`rules.int.test.ts`, `engine.test.ts`, suites que
  miran «Hoy») fallarán en AT1a: hay que sembrar reglas en ellas, no volver a poner defaults.
- [Probable] AT3 y AT5 tocan la bandeja sin red: no romper `clientKey` ni la regla de dueña (v3.2 J).
- [Suponiendo] El servidor puede desplegar a mitad de versión otra vez: cada bloque con esquema pregunta antes de ampliar.
- [Probable] El cifrado de medidas en AT7a reescribe datos existentes: hacerlo idempotente y probarlo con `test-migration.sh`.
