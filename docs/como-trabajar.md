# Cómo pedir trabajo a Claude gastando pocos tokens (web de Claude Code)

**Idea clave:** una sesión nueva por bloque. El contexto vive en el repo (`docs/estado.md`, `CLAUDE.md`), no en la conversación.
Cuanto más larga es una sesión, más cuesta cada mensaje (se relee todo) y más se pierde al compactarse.

## Pasos en claude.ai/code
1. **Sesión nueva** desde la barra lateral, repo `AtleticHomeDesing` (en la web no existe `/clear`: sesión nueva = empezar limpio).
2. **Modo Plan** en el desplegable junto al cuadro de texto (móvil: **+** → **Permission** → **Plan**).
3. **Primer mensaje, solo:** `/model opus` (en la web `/model` siempre lleva el nombre; `opusplan` no consta que funcione).
4. **Segundo mensaje: el encargo** (plantilla abajo; si es grande o dudas del tipo, prepáralo antes con el Gem de Gemini: `docs/gemini-gem.md`). Claude lee los dos ficheros y propone un plan corto. Lo apruebas.
5. **Justo después de aprobar:** `/model sonnet` y cambia el desplegable a **Auto** (o **Accept edits**). Sonnet implementa.
6. **Si se atasca** (falla dos veces o es un problema de diseño): `/model opus`; resuelto, vuelve a `/model sonnet`.
7. **Al terminar** («bloque subido»): cierra la sesión. El siguiente bloque, sesión nueva.

Consejo: `/context` dice cuánto lleva la sesión; si pasa de la mitad, que cierre el bloque y abre otra.

## Ejemplo completo (bloque A de la v2.0)
```
/model opus
```
```
Lee docs/estado.md y CLAUDE.md. Haz la v2.0 bloque A (clubes y cuotas internas).
Decisiones: una atleta puede estar en varios clubes; las cuotas solo se apuntan, no se cobran.
Terminado = puedo crear un club, invitar a una entrenadora y dos atletas, ver el panel del club y apuntar una cuota.
No me preguntes salvo bloqueo. Al acabar: commit, push y actualiza docs/estado.md.
```
(apruebas el plan)
```
/model sonnet
```

## Sin desplegable de modo (desde el 17/12/2026)
Si la web no muestra el desplegable Plan/Auto, **el plan y el modelo se piden en el prompt**:
1. Sesión nueva; primer mensaje `/model opus` (o `/model sonnet` para arreglos y cierres sin migración).
2. Segundo mensaje: **prefijo + encargo**. Prefijos en `docs/roadmap-atleta-prompts.md`: **[OPUS → SONNET]** (plan con Opus, para y espera «adelante»; luego delega la implementación en un subagente Sonnet y revisa su diff), **[OPUS]** (plan y código con Opus: esquema, permisos, seguridad, migraciones) y **[SONNET]** (sin plan).
3. Respondes «adelante» (o corriges el plan). Lo que no cambia: un bloque por sesión.

Lo incómodo [Probable]: el modelo de la sesión **no lo cambia el prompt**; «usa Sonnet» solo funciona como subagente, que arranca sin contexto y relee ficheros. En bloques pequeños sale igual o más caro que seguir en Opus: usa **[OPUS → SONNET]** solo cuando la implementación es larga (varias pantallas, muchos tests). Si `/model sonnet` sigue funcionando como mensaje, escribirlo tras aprobar el plan es la vía más barata.

## Preparar el encargo con Gemini (opcional)
El Gem «Prompts para Atlenza» clasifica la petición, la divide si es grande y entrega: **Cómo lanzarlo**, **Prompt** (≤ 350 palabras, sin repetir `CLAUDE.md`) y **Siguientes bloques**.
Instrucciones, ficheros que adjuntar y refresco tras cada versión: `docs/gemini-gem.md`.

## Plantillas
- **Siguiente bloque:** `Lee docs/estado.md y sigue con el bloque que toque. No me preguntes salvo bloqueo.`
- **Cierre de versión** (con `/model opus`, migración y PR): `Lee docs/estado.md. Cierre de la v2.0: todas las E2E, prueba de la migración (si la versión tiene), Semgrep, licencias, documentación y PR.`
- **Arreglo pequeño** (parche; sin plan, modo Auto, `/model sonnet`): `Lee CLAUDE.md. En /nutrition/micros el calcio sale con 3 decimales; déjalo en entero. Commit y push.`
- **Revisar un fallo de la CI:** `Lee CLAUDE.md. La CI del PR #N falla en <job>; arréglalo con el mínimo cambio.`

## Versiones y documentos (regla fija)
- **Parche** = arreglo sin función nueva · **menor** = bloque o función pequeña · **mayor** = cambio estructural o hito grande. `package.json` se sube al cerrar la versión; el número lo decide la usuaria.
- **Dónde va cada cosa (27/12/2026):** `CLAUDE.md` = reglas de todo el repo; `.claude/rules/<área>.md` = reglas de una zona (Claude las carga solo al leer sus ficheros); `docs/estado.md` = lo vigente, ≤ 80 líneas; `docs/estado-historico.md` = detalle de cada bloque hecho. En un bloque nuevo, el encargo puede nombrar el área: «Lee CLAUDE.md, docs/estado.md y .claude/rules/fichas.md».
- **Tras cada cambio** se actualizan `CLAUDE.md`, `docs/estado.md` y este fichero (si les afecta), en el mismo commit. Las reglas de un área van en su fichero de `.claude/rules/`, no en `CLAUDE.md`. Pídelo en el encargo: «Al acabar: actualiza los documentos».

## Qué modelo
| Tarea | Modelo |
|---|---|
| Diseñar: esquema de BD, permisos, seguridad, migraciones con datos | Opus |
| Implementar un plan aprobado, pantallas, tests, textos, documentación | Sonnet |
| Atasco que no sale al segundo intento | Opus, y luego vuelta a Sonnet |

## Qué no hacer (es lo que más gasta)
- Seguir en una sesión que ya se ha compactado o encadenar varias versiones en la misma sesión.
- Reabrir el modo plan a mitad de un bloque (cada vez se reenvía el plan entero).
- Pedir versiones de 10 o más funcionalidades: mejor 3–4 por bloque.
- Dar las decisiones a medias: si las pones en el primer mensaje, no hay rondas de preguntas.

## Tras cerrar una versión (v3.0.0-preview incluida)
Cuando fusiones el PR de cierre: despliega con `update.sh` y **resube los adjuntos del Gem** (`CLAUDE.md`, `docs/estado.md`, `docs/como-trabajar.md`), porque son una copia (`docs/gemini-gem.md`).

- **Checklist de cierre de versión y de cambios de rutas/env/migraciones:** antes del PR de cierre, revisa el bloque «ACTUALIZAR EN CADA CIERRE DE VERSIÓN» de `scripts/ops/doctor.sh`: `EXPECTED_MIGRATION` = última carpeta de `prisma/migrations`; `PUBLIC_ROUTES`, `PRIVATE_PAGES` y `PRIVATE_API` con las rutas nuevas, movidas o borradas; `CRITICAL_KEYS` si una variable pasa a ser obligatoria (y que esté en `.env.example`). Comprueba con `bash scripts/ops/selftest.sh </dev/null` y `shellcheck scripts/ops/doctor.sh`. Tras desplegar: `bash scripts/ops/doctor.sh --all` (con `COOKIE_SESION` si quieres probar también las rutas internas).
- **E2E repartidas (v3.11):** `e2e.sh all` va en serie. Para acortarlo se pueden usar copias de la carpeta con su propia BD y puerto y una lista de suites cada una; `e2e:v24a` (lee el registro de Postgres) y las suites con IA local simulada (`v19`, `propios`, `asesor`, puertos fijos) no pueden coincidir con otras que usen lo mismo.
- **Medir «Hoy» como entrenadora (v3.12):** `PERF_ROLE=COACH` en `scripts/dev/perf.mts`. No compiles ni lances tests a la vez: el recuento de consultas sale del registro común de Postgres y se contamina.
- **E2E por versión (AT14):** `sh scripts/dev/e2e.sh v3.8` corre el grupo de esa versión (`v3.7`, `v3.8`, `v3.9`, `v3.10`, `v3.16`, `v3.17`, `v3.18`, `v3.21`, `v3.22`, `v3.23`, `v3.24`, `v3.25`, `v3.26`, `v3.27`, `v3.28`, `v3.29`; se pueden mezclar con suites sueltas). Una suite nueva se añade a su grupo (o a `ALL_REST`) en `e2e.sh`; si no, falla `src/test/e2e-groups.test.ts`.
- **Migraciones (AT14):** convención en `docs/arquitectura.md` § Migraciones. Al cerrar una versión con migración: `node scripts/dev/close-migration.mjs` (guarda su hash; desde ahí, tocarla rompe `src/test/migrations-closed.test.ts`).
- **PDF sin navegador (AT14):** `npx vitest run` ya no necesita `CHROMIUM_PATH`; el render real del PDF está en `e2e:v25o` y `e2e:asesor`.
- **Tests de integración:** el sufijo único de los emails/datos es `testStamp()` (`src/test/stamp.ts`), nunca `Date.now()`: dos ficheros en paralelo pueden coincidir en el milisegundo y borrarse los datos entre sí.
- **CI más rápida (01/12/2026):** corre solo en `pull_request` y en push a `main` (antes cada push a una rama `claude/**` la lanzaba dos veces). Las E2E, integración y Docker no esperan a «check»; las suites que no van en el job principal se reparten en **3 trozos paralelos** (`matrix` de `e2e-extra`; **una suite nueva va al trozo que menos tarde**); los tests de integración tienen job propio; un PR **solo de documentación** (`docs/`, `*.md`) salta las E2E, y el stack Docker solo corre si se toca imagen, despliegue, `prisma/`, `scripts/{update,ops,ci}` o dependencias (job «Cambios»). Para lanzarla en una rama sin PR: Actions → CI → Run workflow.
- **Suite E2E nueva:** va en `e2e.sh` y en un grupo de `ci.yml` (`e2e-extra`); `src/test/e2e-groups.test.ts` falla si falta en alguno.
- **Tarea nueva del planificador:** siempre dentro de `job()`; un fallo no puede cortar las demás.
- **CI:** los workflows usan `runs-on: ubuntu-24.04` fijo, no `ubuntu-latest`: cuando GitHub cambia la imagen por defecto la CI puede romperse sin tocar el código (pasó con ubuntu-26.04 el 11/11/2026).
- **«Hoy» en las E2E es el de Madrid, nunca el de UTC** (`new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })`; el contenedor va en UTC y de 00:00 a 01:00/02:00 de Madrid `toISOString().slice(0, 10)` va un día atrás). Tampoco `getUTCDay()`/`getDate()` para el día de la semana, ni `now()` de Postgres para sembrar «hoy». Para probarlo: `faketime -f "@AAAA-MM-DD HH:MM:SS"` (UTC) en la suite **y** en el servidor; lanza `serve.sh` en segundo plano bajo `faketime` (en primer plano no termina).
- **Fin de semana en el cierre:** `v18` y `v25c` dependen del día. Para probarlas en sábado/domingo sin esperar: `apt-get install -y faketime`, servidor y suite bajo `LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1 FAKETIME="@AAAA-MM-DD 12:00:00" FAKETIME_DONT_RESET=1 DONT_FAKE_MONOTONIC=1` (sábado y domingo; el servidor con `serve.sh` y la suite con esas variables exportadas). Probado en los cierres de v3.0.0-preview y v3.0.1-preview. `STAFF_2FA_REQUIRED_FROM` es crítica en `doctor.sh`: sin fecha en `.env.production` el doctor da ERROR.
