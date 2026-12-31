# Prompts · Seguimiento del atleta (AT1–AT14, v3.7–v3.10)

> **Documento histórico:** no describe necesariamente la app de hoy. Los prefijos de encargo siguen en uso. Índice: [docs/README.md](README.md).

Cómo lanzarlos (desde el 17/12/2026 **sin desplegable de modo**: el plan y el modelo se piden en el propio prompt;
ver `docs/como-trabajar.md` § «Sin desplegable de modo»): sesión nueva con Opus (`/model opus` como primer mensaje) →
pegar **el prefijo de su línea «Lanzar»** seguido del prompt → Claude propone el plan y se para → respondes «adelante» →
según el prefijo sigue Opus o delega la implementación en un subagente Sonnet. Un bloque por sesión.
(Histórico: AT1a, AT3, AT5, AT7a y AT9 se hicieron en Opus de principio a fin: esquema y permisos.)
**Antes de AT1a: la usuaria resuelve la Puerta 0 de `docs/roadmap-atleta.md`.**

Prefijos (se pegan delante del prompt, en el mismo mensaje):
- **[OPUS → SONNET]** `Fase 1: propón un plan corto (ficheros, pasos, riesgos) y para; no edites nada hasta que responda «adelante». Fase 2: al aprobarlo, delega la implementación en un subagente con model sonnet pasándole el plan aprobado y las reglas de CLAUDE.md; tú revisas su diff, corres la verificación y haces commit y push. Si el subagente falla dos veces o surge una decisión de esquema, permisos o seguridad, sigue tú.`
- **[OPUS]** `Fase 1: propón un plan corto (ficheros, pasos, riesgos) y para; no edites nada hasta que responda «adelante». Fase 2: impleméntalo tú, sin subagentes.`
- **[SONNET]** (sesión con `/model sonnet`, sin plan) `Hazlo directamente, sin plan previo; si encuentras una decisión de esquema, permisos o seguridad, para y pregúntame.`

Todos dan por hecho: verificación proporcional de `CLAUDE.md` (typecheck, lint, tests de lo tocado y la E2E del bloque),
commit con el autor de `CLAUDE.md` y push, y al acabar «actualiza estado.md, CLAUDE.md y como-trabajar.md si les afecta, y
marca la casilla del bloque en docs/roadmap-atleta.md». Reglas que valen siempre: repo público (ni cifras personales, ni
zonas de lesión, ni umbrales de la usuaria; solo datos sintéticos), las reglas no tienen valor por defecto, nada cambia el
plan sin «Aceptar», una migración por versión con nombre posterior a `20280103080000_v3_6_2_repair`, comprobada con BD vacía,
y una migración ya desplegada no se amplía (pregunta antes de regenerar).

---

## v3.7 · Reglas, lanzamientos y fuerza

### AT1a · Motor de reglas configurable (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Lo incómodo primero, Qué hay hoy, Reglas del documento, Puerta 0 y Bloque AT1a). Haz el Bloque AT1a. Antes de tocar el esquema, pregúntame si desplegué la v3.7 a mitad de versión (solo esa pregunta). Crea la migración 20280201080000_v3_7_features (snapshot.sh antes; prueba con BD vacía y con test-migration.sh): tabla AthleteRule (userId, key, kind, enabled, params Json validado con zod por tipo, message opcional). Catálogo de tipos en lib/rules/catalog.ts SIN valores por defecto (un test falla si un tipo trae un número). evaluateRules (src/lib/rules/engine.ts) pasa a recorrer las reglas activas: los avisos fijos (squeeze*, heel, elbow, feeling-*, weight-*, fat, hrv*, throw-*, fast-cap, jump-cap, km-ramp, monotony, sleep-debt, video-*) pasan a ser tipos de regla desactivables y los textos de acción con zonas o cifras salen del código (texto genérico + message propio). En prefs.ts los umbrales dejan de tener default() (null = sin regla). Migración de datos idempotente en prisma/data-migrations: solo los umbrales que difieren del valor por defecto de hoy se convierten en reglas activas (Puerta 0.2; si no he decidido, aplica el valor por defecto del roadmap y dilo). rulesTodayMany filtra por ámbito: avisos de dolor o síntomas solo con RECOVERY + COACH_RECOVERY, y la entrenadora ve el título, nunca el umbral. Las columnas squeezePain/heelPain/elbowSymptoms se conservan. Adapta los tests existentes sembrando reglas, no volviendo a poner defaults. Terminado = cuenta nueva sin ningún aviso; regla sintética creada y activa avisa, desactivada no; cuenta con un umbral cambiado conserva su aviso tras migrar; entrenadora sin COACH_RECOVERY no ve avisos de dolor. Tests: evaluador por tipo, rules.int.test.ts, migración de datos, architecture.test.ts. EXPECTED_MIGRATION y doctor.sh al día. No me preguntes salvo bloqueo.
```

### AT1b · Ajustes → Mis reglas (importar y exportar JSON)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Bloque AT1b y Puerta 0.6). Haz el Bloque AT1b sobre la tabla AthleteRule de AT1a (sin migración). Página «Mis reglas» en Ajustes: lista con interruptor, editar parámetros y mensaje, añadir desde el catálogo (vacía, sin valores). Exportar todas a JSON versionado { format: "atlenza-rules", version: 1, rules: [...] } e importar con vista previa (nuevas, cambiadas, inválidas) y «Aceptar»; rechaza claves desconocidas, rangos imposibles y otra versión con mensaje claro. Añade private/ y private/*.json a .gitignore (el servidor nunca lee private/) y docs/formato-reglas-json.md con un ejemplo SINTÉTICO. Quita de components/settings/rules-form.tsx los umbrales que ya son reglas. API solo de la dueña (otra cuenta 404); rutas nuevas en doctor.sh. Terminado = en 390 px creo una regla, la desactivo, exporto, borro y reimporto el JSON y la recupero igual. E2E nueva: e2e:reglas (en e2e.sh all). No me preguntes salvo bloqueo.
```

### AT3 · Conteo real de lanzamientos (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Qué hay hoy: conteo y calentamiento, Puerta 0.7 y Bloque AT3). Haz el Bloque AT3. Pregúntame antes de ampliar la migración 20280201080000_v3_7_features si ya está desplegada en el servidor; si sí, crea una migración nueva con IF NOT EXISTS. Esquema aditivo: TechnicalAttempt.kind (completo, aproximación, desde parado, calentamiento…) e implementWeightG por intento (si falta, el de la sesión) y un recuento rápido por tipo en TechnicalSession para quien no anota intento a intento. Una sola función pura countThrows(session, config) que sustituye a las dos COMPETITION_THROWS (src/lib/rules/rules-service.ts y src/lib/training/equipment-service.ts) y aplica QUÉ CUENTA según la configuración de la usuaria (sin configurar, no hay tope: Puerta 0.7). Tope por sesión y semanal como tipos de regla de AT1 (throw-cap-session, throw-cap-week); semana lunes-domingo con el día de Europe/Madrid (test con el cambio de hora de octubre y de marzo). Vista semanal throwWeeks con desglose por tipo. Los datos antiguos dan el mismo total que hoy. Terminado = anoto una sesión con calentamiento, aproximaciones y completos; con «el calentamiento no cuenta» el total semanal no lo suma y al cambiarlo sí; el aviso de tope sale en la sesión que lo supera. Tests: countThrows exhaustivo, desgaste del material sin cambios, semana en el cambio de hora. E2E nueva: e2e:lanzamientos (390 px). No me preguntes salvo bloqueo.
```

### AT2 · Vuelta por escalones y escalada
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Qué hay hoy: Vuelta tras lesión, y Bloque AT2). Haz el Bloque AT2 sobre ReturnProtocol (src/lib/recovery/return-protocol.ts), sin migración (el JSON de phases es retrocompatible). Cada fase gana, todos opcionales y sin valor por defecto: throwCap (sesión y semana, usando countThrows de AT3), intensityMax y advanceAfter (N sesiones sin dolor por encima de maxPain). defaultProtocol no lleva cifras de carga. Evaluador puro returnStep(phases, current, history) → advance | repeat | step-down | blocked, con el motivo («bloqueado: falta X»). La propuesta sale en «Hoy» y en Recuperación como borrador: SOLO «Aceptar» cambia current. Con protocolo activo, sus topes mandan sobre los de AT3. Es salud: ámbito RECOVERY + COACH_RECOVERY para la entrenadora, nada a la IA ni al informe. Terminado = con un protocolo sintético de 3 fases, tras N sesiones sin dolor propone subir; con dolor por encima, repetir o bajar; con un criterio sin marcar, bloqueado; nada cambia hasta «Aceptar». Tests: historiales sintéticos, fases antiguas sin campos nuevos. E2E nueva: e2e:vuelta. No me preguntes salvo bloqueo.
```

### AT4 · Fuerza: RIR y reglas de la RM
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Qué hay hoy: autorregulación, tabla de RM y plan frente a hecho, y Bloque AT4). Haz el Bloque AT4, sin migración. 1) src/lib/training/plan-vs-done.ts compara RIR planificado y real por ejercicio (media de series efectivas). 2) Tipo de regla rir-deviation de AT1 (desviación y nº de sesiones seguidas, sin valores por defecto) → sugerencia de kg para la próxima sesión de ese ejercicio, como borrador con su «por qué»; nunca toca la RM ni el plan. 3) Reglas de la RM configurables: semanas de test, umbral de cambio (rmTestThreshold) y modo de redondeo nearest (hoy) o down (nuevo) en roundTo/loadToKg de src/lib/training/rm.ts; suggestKg no cambia. Terminado = con dos sesiones sintéticas a RIR más bajo del pedido, la próxima propone menos kg con el motivo; con redondeo «hacia abajo» los kg del %RM nunca superan el cálculo exacto (también con perHand); la RM solo cambia al aceptar un test. Tests: planVsDone con RIR, roundTo en los dos modos. E2E: e2e:v16 en verde y suite nueva e2e:fuerza. No me preguntes salvo bloqueo.
```

### Cierre de v3.7
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md. Cierre de la v3.7 (AT1a, AT1b, AT3, AT2, AT4): añade e2e:reglas, e2e:lanzamientos, e2e:vuelta y e2e:fuerza a e2e.sh all; pasa e2e.sh all; prueba la migración 20280201080000_v3_7_features sobre BD vacía y con snapshot.sh --before 20280201080000_v3_7_features + test-migration.sh; Semgrep, licencias, contraste, CHANGELOG, guía («Novedades de la v3.7»), docs/migracion-v3-6-a-v3-7.md, EXPECTED_MIGRATION y rutas en doctor.sh (y selftest.sh si cambia), TERMS_VERSION solo si cambian las condiciones. Abre el PR en borrador. El número de versión lo decido yo: propón 3.7.0 [Suponiendo]. No me preguntes salvo bloqueo.
```

---

## v3.8 · Controles diarios

### AT5 · Control de la mañana (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Lo incómodo 5, Puerta 0.3 y Bloque AT5). Haz el Bloque AT5. Crea la migración 20280301080000_v3_8_features (snapshot.sh antes; BD vacía y test-migration.sh). Zonas propias de la usuaria (BodyZone: nombre cifrado, lado; máx. 20) y anotación diaria MorningCheck CIFRADA con sealJson (dolor 0-10 por zona, síntomas sí/no propios, nota; en claro solo la fecha). Controles periódicos configurables (qué se pregunta y qué días), sin valores por defecto. Lo antiguo (squeezePain, heelPain, elbowSymptoms) se muestra como zonas importadas y se sigue leyendo. VFC por series: varias lecturas → media en hrvRmssdMs (rMSSD; NUNCA en hrvSdnnMs). Pantalla de < 30 s en una vista, 1 toque por zona, que funciona sin red por la bandeja (lib/offline/outbox.ts con clientKey y dueña; no romper v3.2 J). Las reglas de AT1 leen las zonas nuevas. Solo la dueña (ajeno 404); la entrenadora solo con RECOVERY + COACH_RECOVERY; nunca a la IA, informe ni .ics (architecture.test.ts); exportación solo con sensitive=1. Terminado = a 390 px anoto 3 zonas, un síntoma y 3 lecturas de VFC en < 30 s, también sin red; una regla «zona > n» avisa con mi dato; la BD no tiene texto en claro. Tests: cifrado, otra cuenta, sin red. E2E nueva: e2e:manana (mide el tiempo). No me preguntes salvo bloqueo.
```

### AT6 · Cierre de sesión
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Bloque AT6). Haz el Bloque AT6. Pregúntame antes de ampliar 20280301080000_v3_8_features si ya está desplegada (si sí, migración nueva con IF NOT EXISTS). Al cerrar una sesión: dolor durante (zonas de AT5, 0-10; los feelings antiguos se siguen leyendo), sRPE (sessionRpe), lanzamientos por tipo (AT3), vídeo contado y RIR real prerrellenado con el planificado. Dolor «a la hora» y «al día siguiente» con push (lib/push, respeta quietHours, una vez por sesión con NotificationLog; comprueba el silencio ANTES de gastar la clave, como en v3.2 Q) que abre una hoja de 1 toque; dolor cifrado como en AT5. Las reglas de AT1 y el escalón de AT2 usan los tres momentos. Sin red por la bandeja con clientKey. Terminado = cierro una sesión en ≤ 5 toques con todo prerrellenado; a la hora y al día siguiente me llega el aviso y anoto el dolor en 1 toque; AT2 lo tiene en cuenta. Tests: push una vez, en silencio se reintenta, otra cuenta no. E2E nueva: e2e:cierre. No me preguntes salvo bloqueo.
```

### AT7a · Domingo: medidas y fotos cifradas (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Puerta 0.5 y Bloque AT7a). Haz el Bloque AT7a. Pregúntame antes de ampliar 20280301080000_v3_8_features si ya está desplegada. Perímetros y suma de pliegues en un registro CIFRADO (sealJson); migra los BodyMeasure en claro a cifrado de forma idempotente y deja de escribir en claro. Fotos de progreso cifradas, solo la dueña, con tope de tamaño y de nº por domingo en Ajustes; nunca a la entrenadora en esta versión. Vista del domingo con tendencia (sin dato = null, nunca 0); el ISAK (lib/health/isak*) sigue aparte y no se mezcla. Exportación solo con sensitive=1; lib/ai/** no lo importa (architecture.test.ts). Terminado = anoto perímetros, pliegues y una foto; la BD no tiene nada en claro; la tendencia los muestra; la exportación sin sensitive=1 no los trae; otra cuenta y entrenadora 404. E2E nueva: e2e:domingo (390 px, axe claro/oscuro/.hc). No me preguntes salvo bloqueo.
```

### AT7b · Ajuste de kcal por medidas y avisos de peso
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Bloque AT7b). Haz el Bloque AT7b, sin migración. Tipo de regla opcional de AT1 «ajuste por medidas» (cintura, suma de pliegues, peso; sin valores por defecto) → BORRADOR de cambio de kcal con «Aceptar», dentro de los topes fijos de goalOffset (lib/nutrition/expenditure.ts) y de las barreras de lib/nutrition/weight-goal.ts; menores y sin fecha de nacimiento solo mantener; el servidor revalida. Los avisos weight-up, weight-block, weight-min y fat ya son reglas desactivables (AT1a): comprueba que desactivarlos funciona. lib/ai/** no importa nada nuevo. Terminado = con medidas sintéticas que lo justifican aparece un borrador de kcal dentro de los topes; al aceptarlo cambia el objetivo; desactivo los avisos de peso y no vuelven. Tests: topes y menores. E2E: e2e:gasto y e2e:dietas en verde + casos en e2e:domingo. No me preguntes salvo bloqueo.
```

### AT8 · «Hoy» del atleta en una sola pantalla
```
Lee docs/estado.md, CLAUDE.md, docs/diseno-v3.md y docs/roadmap-atleta.md (Bloque AT8). Haz el Bloque AT8, sin migración. «Hoy» reúne, por momento del día: control de la mañana (AT5) si toca, sesión del día con su tope de lanzamientos y escalón (AT2/AT3), avisos de reglas activas (AT1), cierre o dolor pendiente (AT6) y kcal del día. Una sola acción principal (un único botón relleno); sin datos de salud para quien no tiene consentimiento. No rediseñes lo que ya cumple v3.0 H. Terminado = a 390 px, por la mañana veo primero el control; tras entrenar, el cierre pendiente; sin nada pendiente, la sesión del día; todo en una pantalla, smallTargets = 0. E2E: e2e:v30h y e2e:v30g en verde + nueva e2e:hoy-atleta (axe claro/oscuro/.hc). No me preguntes salvo bloqueo.
```

### Cierre de v3.8
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md. Cierre de la v3.8 (AT5, AT6, AT7a, AT7b, AT8): añade e2e:manana, e2e:cierre, e2e:domingo y e2e:hoy-atleta a e2e.sh all; pasa e2e.sh all; prueba la migración 20280301080000_v3_8_features sobre BD vacía y con snapshot.sh --before 20280301080000_v3_8_features + test-migration.sh; Semgrep, licencias, contraste, CHANGELOG, guía, docs/migracion-v3-7-a-v3-8.md, EXPECTED_MIGRATION y rutas en doctor.sh; sube TERMS_VERSION (zonas y fotos cambian el tratamiento) y actualiza la política. Abre el PR en borrador. Número: propón 3.8.0 [Suponiendo]. No me preguntes salvo bloqueo.
```

---

## v3.9 · Plan, exportación y competiciones

### AT9 · Importar el plan en JSON versionado (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Qué hay hoy: Importar el plan, y Bloque AT9). Haz el Bloque AT9. Escribe docs/formato-plan-json.md (esquema versionado: format, version, mesociclo, semanas, días, bloques, filas con %RM o kg, topes de lanzamientos por sesión; ejemplo SINTÉTICO) y el zod en src/lib/planning/plan-import/json.ts. Entra por el mismo camino que PDF y Word (previewPlanImport → commitPlanImport/materialize): vista previa, PlanMeso.version y diff por día con la huella existente; reimportar la misma versión no cambia nada y una versión nueva solo toca lo planificado, nunca lo hecho. Kg recalculados con la RM actual (loadToKg) y aviso si cambian respecto a la versión anterior. Errores con la ruta del campo. El PDF sigue exigiendo la cabecera «M\d{1,2} · …» (parse.ts) y no se toca. Solo crea la migración 20280401080000_v3_9_features si de verdad hace falta (pregúntame antes si dudas). Terminado = subo un JSON sintético, veo la vista previa con los kg calculados y lo acepto; subo la v2 y veo qué días cambian y qué kg suben o bajan antes de aceptar. Tests: plan-import.int.test.ts y fixture JSON. E2E nueva: e2e:plan-json. No me preguntes salvo bloqueo.
```

### AT10 · Exportar la semana en markdown y JSON
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Bloque AT10). Haz el Bloque AT10, sin migración. GET /api/training/week/export?week=…&format=md|json solo de la dueña (otra cuenta 404): plan, hecho, lanzamientos por tipo, RIR, sRPE y avisos; dolor, zonas y medidas SOLO con sensitive=1. AUTHORSHIP_NOTICE idéntico en los dos formatos (src/test/export-notice.test.ts). El JSON usa el formato de AT9 para lo planificado: ida y vuelta sin pérdidas. Ruta en doctor.sh. Terminado = descargo la semana en markdown legible y en JSON; el JSON se reimporta como plan sin pérdidas en lo planificado; sin sensitive=1 no sale salud. Caso nuevo en e2e:plan-json. No me preguntes salvo bloqueo.
```

### AT11 · Competiciones con condición para participar
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md (Bloque AT11). Haz el Bloque AT11. Una competición (isCompetition o día marcado del plan) puede llevar condiciones: reglas de AT1 que deben cumplirse N días antes (dolor de zona, fase de AT2 alcanzada, criterios marcados), sin valores por defecto. Estado «puedes / no todavía / falta dato» con su motivo, en «Hoy» y en la cuenta atrás (src/lib/planning/competition.ts). Sin dato = «falta dato», nunca «puedes». Nunca bloquea: avisa. Es salud: mismo ámbito que AT2. Solo ampliará la migración de v3.9 si no cabe como regla de AT1 (pregúntame antes). Terminado = con una competición sintética y una condición de dolor, el estado pasa de «no todavía» a «puedes» al anotar el control que la cumple. E2E nueva: e2e:competir. No me preguntes salvo bloqueo.
```

### Cierre de v3.9
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md. Cierre de la v3.9 (AT9, AT10, AT11): añade e2e:plan-json y e2e:competir a e2e.sh all; pasa e2e.sh all; si hay migración 20280401080000_v3_9_features, pruébala sobre BD vacía y con snapshot.sh --before + test-migration.sh; Semgrep, licencias, CHANGELOG, guía, docs/migracion-v3-8-a-v3-9.md, EXPECTED_MIGRATION y rutas en doctor.sh. Fin del congelado: anótalo en estado.md y en docs/roadmap-entrenadora.md (E4–E10 vuelven a la cola; E11 sigue antes de fichas reales). PR en borrador. Número: propón 3.9.0 [Suponiendo]. No me preguntes salvo bloqueo.
```

---

## v3.10 · Rendimiento y deuda

### AT12 · Medir rendimiento
Lanzar: **[OPUS → SONNET]** (el plan decide qué y cómo medir; el script y el informe son implementación).
```
Lee docs/estado.md, CLAUDE.md, docs/ttfb-v2-4.md y docs/roadmap-atleta.md (Bloque AT12). Haz el Bloque AT12: SOLO medir, sin optimizar ni migración. Script reproducible en scripts/dev/ que mide TTFB y tiempo de carga de «Hoy», /training, /recovery y /nutrition a 390 px, consultas de Prisma por página y tamaño de JS por ruta; córrelo dos veces (resultados estables ± 10 %). Informe docs/rendimiento-v3-10.md con tabla de cifras y los 5 peores puntos con su causa probable ([Seguro]/[Probable]/[Suponiendo]). Datos sintéticos. Terminado = tabla con cifras medidas y los 5 peores con su causa. No me preguntes salvo bloqueo.
```

### AT13 · Optimizar solo lo medido
Lanzar: **[OPUS → SONNET]** (si el plan pide un índice = migración: Opus para, pregunta y lo hace él).
```
Lee docs/estado.md, CLAUDE.md y docs/rendimiento-v3-10.md. Haz el Bloque AT13: ataca únicamente los puntos del informe de AT12 (índices, N+1, select, carga diferida) y vuelve a medir con el mismo script. Cada cambio con su antes/después en docs/rendimiento-v3-10.md; lo que no mejora se revierte. Si hace falta un índice, para y pregúntame: sería una migración aparte y nunca se amplía una ya desplegada. Terminado = mejora medida en los puntos tocados, sin regresiones en las E2E de esas páginas. No me preguntes salvo bloqueo.
```

### AT14 · Deuda
Lanzar: **[OPUS → SONNET]** (la convención de migraciones y su test los diseña Opus en el plan; el resto, Sonnet).
```
Lee docs/estado.md, CLAUDE.md, docs/arquitectura.md y docs/roadmap-atleta.md (Bloque AT14). Haz el Bloque AT14, sin migración. 1) scripts/dev/e2e.sh con grupos por versión (v3.7, v3.8, v3.9) además de all. 2) npm audit: la CI ya corre npm audit --omit=dev --audit-level=high (.github/workflows/ci.yml); documenta la política y la decisión sobre el moderado pendiente (fast-xml-parser) sin cambiar dependencias salvo que yo lo apruebe. 3) Convención de migraciones en docs/arquitectura.md (nombre, una por versión, nunca ampliar una desplegada, IF NOT EXISTS, prueba con BD vacía) y un test que falle si una migración cerrada cambia. 4) Tests de PDF sin Chromium: separa el HTML de la impresión (pdf-render, study-manual, informe de nutrición) y pruébalo sin navegador; el render real queda en E2E. Terminado = npx vitest run pasa en un contenedor sin CHROMIUM_PATH y la convención está escrita y vigilada por un test. No me preguntes salvo bloqueo.
```

### Cierre de v3.10
Lanzar: **[SONNET]** (sin migración ni esquema; si `e2e.sh all` falla por diseño, `/model opus`).
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-atleta.md. Cierre de la v3.10 (AT12–AT14, sin migración): e2e.sh all, Semgrep, licencias, contraste, CHANGELOG, guía, docs/migracion-v3-9-a-v3-10.md, doctor.sh al día. PR en borrador. Número: propón 3.10.0 [Suponiendo]. No me preguntes salvo bloqueo.
```

---

## Orden mínimo útil (si solo da tiempo a una parte)
**AT1a → AT1b → AT3 → AT2 → AT5 → AT6** (8–9 sesiones): reglas sin valores propios, conteo real de lanzamientos, vuelta por escalones, control de la mañana y cierre de sesión. Quedan fuera AT4, AT7–AT14. Cierra la v3.7 (con AT1–AT3 y, si quieres, AT4) antes de empezar AT5 para no mezclar migraciones.
