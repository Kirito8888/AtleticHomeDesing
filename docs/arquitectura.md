# Atlenza — Arquitectura

Visión de conjunto (revisada en la v3.29.0, 02/01/2027): qué piezas hay, cómo viajan los datos y por qué se tomó cada decisión importante. El detalle (API, fórmulas de carga, RAG) está en [`manual_backend.md`](../manual_backend.md), y el despliegue en [`manual_docker_debian.md`](../manual_docker_debian.md).

## Servicios en producción

```mermaid
flowchart LR
  subgraph Cliente
    PWA["Navegador / PWA<br/>(service worker, push)"]
  end
  subgraph Servidor Debian
    NPM["Nginx Proxy Manager / Caddy<br/>HTTPS :443"]
    WEB["web — Next.js 16 standalone<br/>127.0.0.1:3000"]
    DB[("db — PostgreSQL 17 + pgvector<br/>datos · cola pg-boss · vectores")]
    MIG["migrate (perfil tools)<br/>prisma migrate deploy + seed"]
    BAK["backup (perfil backup)<br/>pg_dump cifrado con age"]
    GD["Google Drive<br/>(copias cifradas, opcional)"]
  PGA["pgadmin (perfil pgadmin)<br/>solo por túnel SSH"]
    F2B["fail2ban<br/>lee journald"]
  end
  GEM["IA<br/>(servidor local primero; Gemini, OpenAI o compatible y Anthropic<br/>según configuración y consentimiento)"]
  OFF["OpenFoodFacts<br/>(catálogo local de marcas españolas, sincronización semanal)"]
  TG["Telegram Bot API<br/>(sondeo getUpdates; sin webhook)"]
  STR["Strava API<br/>(OAuth por usuario; sondeo horario)"]
  PUSH["Servicios push<br/>FCM · Mozilla · Apple · WNS"]

  PWA -- HTTPS --> NPM --> WEB
  WEB --> DB
  MIG --> DB
  BAK --> DB
  PGA --> DB
  WEB -. "logs [auth] login fallido" .-> F2B
  WEB --> GEM
  WEB --> OFF
  WEB --> TG
  WEB --> STR
  WEB --> PUSH
  WEB --> GD
```

`web` lleva todo dentro de un mismo proceso Node:

- las páginas (Server Components) y la API REST;
- el **planificador**: tareas horarias en `src/lib/scheduler.ts`, arrancadas desde `src/instrumentation.ts`;
- el **trabajador de la cola** de ingesta de apuntes (pg-boss sobre la misma PostgreSQL; sin Redis);
- desde la v1.10, el **OCR** con `tesseract` y `pdftoppm`, instalados en la imagen y llamados con `execFile` (`src/lib/files/ocr.ts`).

Todas las conexiones salen de `web`; nada externo llama al servidor salvo las vueltas de OAuth de Strava (`/api/strava/callback`) y de Google Drive (`/api/admin/backups/drive/callback`), que pasan por el navegador de la persona, y los envíos del Atajo de iOS con token personal.

## Capas del código

```mermaid
flowchart TB
  P["src/proxy.ts<br/>sesión obligatoria + CSP con nonce"] --> PG
  PG["Páginas — src/app/(app)/**/page.tsx<br/>Server Components"] --> S
  C["Componentes cliente — src/components/**"] --> A
  A["API REST — src/app/api/**/route.ts<br/>route() + zod + requireUser()"] --> S
  S["Servicios — src/lib/*/service.ts<br/>dominio con acceso a BD"] --> L
  S --> PR["Prisma 7 (cliente generado en src/generated/prisma)"]
  L["Lógica pura con tests<br/>tss · pmc · readiness · ledger · parsers"]
  PR --> DB[(PostgreSQL)]
```

- **Leer:** las páginas llaman a los servicios directamente, sin pasar por HTTP.
- **Escribir:** los componentes cliente llaman a la API y después `router.refresh()`.
- **Lógica pura** (sin BD ni red): cálculo de carga, contabilidad, troceado de texto, FSRS y lectores de ficheros (FIT/GPX/TCX, CSV/Norma 43, plan en PDF). Es lo que más tests tiene.

## Flujos de datos principales

**Registrar una sesión.**

1. `createTrainingSession()` calcula el TSS con los umbrales vigentes ese día.
2. Guarda la cabecera y su detalle (fuerza, técnica o pista) en una transacción.
3. Detecta marcas personales.
4. Rehace la serie PMC (CTL/ATL/TSB/ACWR) desde esa fecha.

**Importar la planificación.**

1. El zip o los PDF llegan en memoria (no se guardan) y se leen con sus coordenadas.
2. El parser saca días, tablas y versiones.
3. Se guardan en `PlanMeso`/`PlanDay`.
4. Solo la versión activa se convierte en sesiones `PLANNED`, ciclos y competiciones.

Reimportar respeta lo ya hecho. Detalle en `manual_backend.md` § 3.1b.

**Apuntes (RAG).**

1. Subida: el documento queda en estado PENDING.
2. La cola pg-boss extrae el texto, lo trocea y crea los embeddings.
3. Se guardan en `DocumentChunk` con un índice HNSW.
4. El chat busca por similitud y cita las fuentes.

**Notificaciones.** El planificador o un evento (por ejemplo, un inicio de sesión nuevo) llama a `sendToUser()`. Este cifra el mensaje (RFC 8291, VAPID) y lo envía solo a los dominios push permitidos (anti-SSRF).

**Borrador antes de guardar.** Lo que sale de la IA, de una foto, de la voz o de una detección (comidas, recetas, menús, suscripciones, ajustes de kcal) se enseña y solo se escribe al aceptar.

**Sin red.** El formulario abierto guarda en IndexedDB (`lib/offline/`) y reenvía al volver, sin duplicar (`clientKey`/`clientId`).

**Compartir un vídeo (v3.28).** La dueña marca el consentimiento en cada vídeo → `ThrowVideoShare` (uno a uno, vínculo directo) → la entrenadora lo ve descifrado al vuelo, sin descarga, y comenta en un fotograma. Cortar es inmediato en el servidor; el visor abierto se cierra en 10 s como mucho.

## Seguridad y aislamiento

```mermaid
flowchart LR
  R[Petición] --> PX["src/proxy.ts<br/>firma del token + CSP con nonce<br/>(sin BD; no cubre /api)"]
  PX --> PGS["Página: pageUser()"]
  R --> RT["API: route() en lib/api.ts<br/>Origin · reqId · errores · métricas"]
  RT --> RU["requireUser()<br/>401 · términos vigentes (403)"]
  PGS --> CS["currentSession = cache(auth)<br/>una consulta de revocación por petición"]
  RU --> CS
  CS --> RA["resolveAthleteId(user, atleta, ámbito, modo)<br/>lib/auth/session.ts"]
  RA --> SV["Servicio con acceso a BD"]
```

- **Sesión.** JWT de 7 días (`src/auth.ts`). El callback `jwt` relee al usuario y devuelve `null` si cambió `sessionVersion` o está suspendido o borrado: así se revocan los tokens ya emitidos. Esa comprobación la hacen `currentSession` (layout de `(app)` con `pageUser`, páginas) y `requireUser` (API). **Desde AT13b (v3.10) el proxy no consulta la BD**: usa `src/auth-proxy.ts` (misma configuración, `auth.config.ts`), que solo verifica la firma y la caducidad, para que el prefetch de enlaces no lea `User` en cada petición; un token revocado pasa el proxy y el layout lo manda a `/login`. `proxy.ts` deja públicas solo `/login`, `/register`, `/reset`, `/offline` y `/legal`; «con sesión no se ve /login» lo decide el layout de `(auth)` con la comprobación completa (en el proxy haría un bucle con un token revocado). **Las rutas `/api` se protegen a sí mismas** (`route()` + `requireUser()`). Vigilado por `src/test/proxy-auth.test.ts` y `e2e:sesion`.
- **Roles:** `ATHLETE`, `COACH`, `ADMIN`. El ADMIN global **no** tiene atajo a los datos de nadie: pasa por el mismo vínculo, ámbito y art. 18.
- **Vínculo y ámbitos.**
  - `CoachAthlete` (entrenadora ↔ atleta): `status` PENDING/ACTIVE/REVOKED, `canPlan` y `scopes: CoachScope[]`.
  - Ámbitos `CoachScope`: `LOAD`, `SESSIONS`, `RECOVERY`, `PLANNING`, `REPORTS`, `NUTRITION`. `RECOVERY` y `NUTRITION` exigen consentimiento expreso y nunca nacen marcados.
  - Los clubs dan acceso por `OrgMember` (también con `scopes` y `canPlan`); `mergeGrants()` une los permisos del vínculo 1:1 y de los clubs.
  - `resolveAthleteId()` es **la única puerta** para leer o escribir datos de otra persona: exige vínculo/club ACTIVE, que no haya limitación (art. 18), el ámbito pedido y, para escribir, `canPlan`. `readableScopes()` es la versión por lotes del panel del club.
  - **Finanzas y Estudio nunca se comparten** por este camino.
  - Fichas sin cuenta (`managedById`): su entrenadora tiene permiso implícito, sin `RECOVERY`; archivada, solo lectura.
  - **Vídeos:** ni `resolveAthleteId` ni el club dan acceso. Solo existe el compartido uno a uno (`ThrowVideoShare`).
- **Privacidad.**
  - Art. 18: `User.processingRestrictedAt` (`assertNotRestricted` en `lib/privacy/service.ts`), comprobado también en la IA y en la vista de la entrenadora.
  - Strava: `lib/strava/policy.ts` (`notFromStrava`, `visibleTo`): lo importado de Strava solo lo ve su dueña, y no va a la IA, al `.ics` ni a la entrenadora.
  - Salud cifrada (ciclo, mujer, `HealthLog`, biomarcadores, alergias, dolor, medidas…): AES-256-GCM (`lib/security/secret-box.ts`, `data-key.ts`, rotación con `DATA_ENCRYPTION_KEY_PREVIOUS`); nunca va a la IA.
  - **Consentimiento de salud:** sin `HEALTH` vigente no se guarda salud (`needsHealthConsent` en `request-context.ts`); retirarlo la borra (`lib/privacy/health-erase.ts`).
  - **Ficheros cifrados en disco:** fotos, justificantes, vídeos e imágenes de tarjetas. Toda columna cifrada va en la rotación (`rotate-coverage.test.ts`).
- **Abuso y rastro.** `rate-limit-db.ts` (persistente, tabla `RateLimitHit`) con `rate-limit.ts` como respaldo en memoria; `login-guard.ts` (fallos por email+IP, cookie de dispositivo firmada, retraso progresivo); auditoría encadenada `SecurityEvent` (HMAC + `pg_advisory_xact_lock` por usuario); `lib/log.ts` con lista blanca y `scrubText`.
- **Enlaces públicos** (informe, `.ics`, informe de salud): token de 32 bytes, solo se guarda el hash.

**Reglas para una ruta nueva:** (0) con `[id]`, probar el aislamiento (`route-isolation*.int.test.ts`); (1) `route()` + `requireUser()`; (2) si toca datos de otra persona, `resolveAthleteId` con el ámbito mínimo; (3) si lee sesiones de otra persona, `notFromStrava` y alta en `strava/privacy.int.test.ts`; (4) nada de salud cifrada a la IA; (5) nada escribe en el plan, los objetivos ni las finanzas sin borrador y confirmación; (6) si guarda salud fuera de los prefijos de `needsHealthConsent`, `assertHealthConsent`.

## Cadena de suministro (v3.0 · Bloque E)

- **Acciones de GitHub por SHA completo.** Todo `uses:` de `.github/workflows/*` va como `owner/repo@<sha de 40 hex> # vX.Y.Z` (la etiqueta, solo como comentario). Dependabot (`github-actions`, un PR semanal agrupado) actualiza SHA y comentario a la vez. `src/test/workflows-pinned.test.ts` falla si aparece una etiqueta suelta o un workflow sin `permissions:`. Permisos mínimos: `contents: read` global; `packages: write` solo en el job que publica la imagen.
- **Prisma sube a mano y entero.** `prisma`, `@prisma/client` y `@prisma/adapter-pg` van a la misma versión; Dependabot ignora la mayor. Prisma 8 no trae `prisma generate`: hay que migrar el generador antes.
- **Arquitectura: la IA no alcanza la salud cifrada.** `src/test/architecture.test.ts` recorre los imports (directos y transitivos) de `src/lib/ai/**` y falla si llegan a `lib/health/isak*`, `cycle*` o `women*` (complementa `isak-isolation.test.ts`, que vigila por texto).
- **Cabeceras (V3-S10).** `Permissions-Policy` conserva `microphone=(self)` **porque se usa** (botón «Dictar», `components/training/voice-session.tsx`). La CSP lleva `report-uri /api/csp-report` y `report-to csp-endpoint`; la cabecera `Reporting-Endpoints` apunta a la misma ruta (no hay un endpoint de reporting aparte).
- **Deuda: `style-src 'unsafe-inline'`.** Lo exigen los atributos `style` de Recharts, sonner y las barras de progreso (un nonce no cubre atributos). Riesgo bajo (CSS, no scripts). Salida: separar `style-src-elem` (con nonce) de `style-src-attr` y eliminar los estilos inline o pasarlos a clases cuando las librerías lo permitan; hasta entonces no se toca.
- **Calendario de subida a Node 24 (V3-S11).** `unpdf` 2.1.0 declara Node ≥ 24 y funciona en Node 22 (Dockerfile y CI). Node 22 sale de mantenimiento el 30/04/2027. Plan: [Probable] rama de prueba en la versión siguiente a v3.0 cambiando a la vez `NODE_VERSION` del Dockerfile, `node-version` de `ci.yml` y `@types/node` (y retirando su `ignore` mayor de `dependabot.yml`), con `e2e.sh all`; despliegue **antes de marzo de 2027**. Disparador anticipado: una versión de `unpdf` o de una dependencia que deje de funcionar en 22.
- **Guarda SSRF (v3.0 S · V3-S04).** `lib/security/ssrf.ts`: rangos por bytes (NAT64, 6to4, Teredo, IPv4 mapeada en cualquier forma), resolución única y `pinnedFetch` (conecta a las IP comprobadas, sin redirecciones, tope 20 MB). Con `LOCAL_AI_ONLY` el camino externo sigue cerrado.
- **Copias privadas del SW (V3-S06).** TTL de 24 h con sello `x-atlenza-cached-at` (sin sello = caducada); 401 o redirección a `/login` purgan `lifeos-v4-pages` y `lifeos-share`; la página lo repite con `purgePrivateCaches` (`api()`, bandeja y cierre de sesión).
- **Política de `npm audit` (AT14, 18/12/2026).**
  - **CI (bloqueante):** `npm audit --omit=dev --audit-level=high` en `ci.yml`: una alta o crítica en una dependencia de producción rompe la CI y se arregla **antes de fusionar** (subida de versión o `overrides`, como `effect` en v3.0 y `cross-spawn` en v3.3).
  - **Revisión mensual (manual):** el primer lunes de cada mes, `npm audit --omit=dev` y `npm audit` completo; el resultado se anota en `docs/estado.md`.
  - **Moderadas y bajas de producción:** se agrupan en la siguiente versión menor si hay arreglo sin cambio mayor; si el único arreglo es un salto mayor o no hay arreglo, se anota aquí con por qué no afecta y se revisa cada mes.
  - **Solo de desarrollo** (lint, test, build): solo se arreglan si afectan a la CI o a la imagen; nunca a costa de un salto mayor de una herramienta sin su propia sesión.
  - **Ninguna dependencia cambia sin aprobación de la usuaria** (salvo una alta/crítica de producción que rompa la CI: se arregla y se le dice en el PR).
  - **Decisiones vigentes (18/12/2026) [Seguro, `npm audit` de hoy]:** producción **0** avisos. **`fast-xml-parser` (5.12.1): sin aviso abierto** — el moderado que figuraba pendiente era GHSA-474x-hrwr-fgx4 (bajo) y quedó resuelto con 5.12.0 en v2.11.0; no se toca. Desarrollo: **8 moderados** en la cadena `typescript-eslint` → `@typescript-eslint/typescript-estree` → `minimatch` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) y `semver` (GHSA-rfgr-cjwv-66j6): ReDoS; [Probable] los patrones y rangos que reciben salen de nuestra configuración del lint y de la versión de TypeScript, no de datos de usuarias; [Seguro] no llegan a producción (`--omit=dev` = 0) ni a la imagen. **Decisión (aprobada por la usuaria el 18/12/2026):** subir `typescript-eslint` de 8.71 a 8.76 (solo el lock, sin salto mayor) en un PR aparte, Kirito8888/AtleticHomeDesing#276. Al fusionarlo, `npm audit` completo da 0.
  - **24/12/2026 (v3.10.3):** dos altas nuevas de producción (`es-toolkit` GHSA-mc5p-3gj7-h877, `mysql2` GHSA-f763-mv98-7rv9) rompían la CI: `es-toolkit` 1.54.0 (solo lock) y override de `mysql2` a 3.27.0; producción vuelve a 0. Desarrollo: 1 alta en `parse5` (GHSA-wp8c-jm64-5g84, DoS), sin tocar: no llega a producción ni a la imagen.
  - **26/12/2026 (v3.13.1):** `parse5` 8.1.1 (solo lock, con `entities` 9.0.0; desarrollo, aprobado por la usuaria): `npm audit` a 0 también en desarrollo.
  - **27/12/2026 (v3.15.1):** menores de Dependabot #280 (Next 16.5.3, `fflate` 0.8.4…) y `@simplewebauthn/{server,browser}` 14.2.0 (#265); 0 avisos. Imagen: parches del día en las tres propias y Trivy sobre todas.
  - **27/12/2026 (v3.16.0):** alta de `mediabunny` 1.66.8 (MPL-2.0, versión fija, aprobada por la usuaria) para cortar vídeo en el navegador sin recodificar. Descartadas: `ffmpeg.wasm` (GPL, 125 MB) y `mp4box` (habría que montar el corte a mano). Si se modifica su código, hay que publicar esos cambios.
  - **31/12/2026 (v3.21.0):** dos avisos nuevos en `ws` 8.23.1 (altas de producción, DoS; GHSA-rx28-c24h-x234 y GHSA-w7p6-25gg-jppr) rompían la CI: `ws` 8.23.4 (solo lock; lo trae `@google/genai`); producción vuelve a 0. Desarrollo: 1 alta y 1 moderada, entre ellas `minimatch` bajo `typescript-estree` (GHSA-p9q2-3w37-w9wr), sin tocar: no llegan a producción ni a la imagen.
  - **31/12/2026 (v3.23.0):** aviso alto nuevo en `js-yaml` 4.3.2 (CVE-2026-162278; desarrollo, lo trae `eslint`, pero Trivy lo encuentra en la imagen de migraciones y rompía la CI): `js-yaml` 4.3.3 (solo lock). Producción sigue en 0. Desarrollo: 2 moderadas (`minimatch`, GHSA-p9q2-3w37-w9wr y GHSA-69rp-mmxg-f33g, y `@isaacs/nonrecursive-glob-match`), sin tocar.

## Migraciones (convención, AT14)

Vigilada por `src/test/migrations-closed.test.ts` (sin BD; corre en `npx vitest run` y en la CI).

1. **Nombre:** `AAAAMMDDhhmmss_vX_Y[_Z]_motivo` en minúsculas (`20280301080000_v3_8_features`, `20280102080000_v3_6_1_repair`). La fecha es la del orden de aplicación, no la de hoy: siempre posterior a la última. Única excepción histórica: `20261005074118_init`.
2. **Una por versión** (`…_vX_Y_features`), creada por el primer bloque con esquema y regenerada por los siguientes con `snapshot.sh --before <migración>` + `regen-mig.sh`. El SQL de datos que el generador no puede producir (`ALTER TYPE … ADD VALUE`, `DROP NOT NULL`, conversiones) va en `prisma/data-migrations/<migración>.sql`, que `regen-mig.sh` vuelve a añadir en cada regeneración. Excepción solo por indicación expresa de la usuaria (`v3_4_nc10a`).
3. **Solo aditivas:** tablas, columnas opcionales o con valor por defecto, índices, valores de enum. Nada de `DROP` ni de cambios de tipo: la imagen anterior tiene que funcionar con el esquema nuevo (`update.sh` vuelve atrás sin tocar la BD).
4. **Nunca se amplía una migración ya desplegada** en el servidor (Prisma no la reaplica: faltaron tablas en v3.6.1 y columnas en v3.6.2). Antes de regenerar la abierta, **preguntar a la usuaria si desplegó a mitad de versión**. Si lo hizo, el cambio va en una migración nueva `…_repair` (o en la de la versión siguiente).
5. **Reparaciones idempotentes:** `CREATE TABLE|INDEX … IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ADD VALUE IF NOT EXISTS`, y tipos y claves ajenas en `DO $$ BEGIN … EXCEPTION WHEN duplicate_object THEN NULL; END $$`. El test lo comprueba en toda migración `*_repair`. Antes de darla por buena, diff contra el esquema **real** del servidor (`prisma migrate diff --from-config-datasource`, solo lectura).
6. **Prueba con BD vacía** en cada bloque con esquema: `prisma migrate deploy` sobre una BD nueva + `prisma migrate diff --to-schema prisma/schema.prisma` vacío; y `test-migration.sh` sobre copia (antes = después). Tras regenerar con SQL de datos, otra vez con BD vacía.
7. **Cierre:** al cerrar la versión, `node scripts/dev/close-migration.mjs` añade el hash (sha256 de `migration.sql` y del SQL de datos, con finales de línea normalizados) a `prisma/closed-migrations.json`. Desde ahí **cualquier cambio rompe el test**. El script nunca reescribe una entrada existente: un hash no se «actualiza», se arregla con una migración nueva.
8. **Reglas que vigila el test:** nombre; las cerradas no cambian, no desaparecen ni ganan SQL de datos; **como mucho una abierta y es la más nueva**; ningún SQL de datos huérfano; reparaciones idempotentes; `EXPECTED_MIGRATION` de `doctor.sh` = la última migración.

## Trabajo en segundo plano

- `src/instrumentation.ts` arranca (solo runtime Node y con `DATABASE_URL`) el planificador y el trabajador de ingesta.
- **pg-boss** (`lib/jobs/queue.ts`): esquema `pgboss` en la misma BD y **una sola cola**, `ingest-document` (reintentos 2, caducidad 15 min, `batchSize` 1; `singletonKey` = id del documento). Extrae, trocea y calcula los embeddings de los apuntes.
- **Planificador** (`lib/scheduler.ts`): **no es pg-boss**, es `setInterval` (incluye recordatorios de eventos del club y la subida a Drive). Tick horario (limpieza, resumen, recordatorios, citas, plazos, suscripciones, entrenadora, Strava, catálogo), `safetyTick` cada 5 min (seguridad, métricas, vigilancia) y Telegram cada 30 s. `SCHEDULER_ENABLED=false` lo apaga.
- **Varias réplicas:** cada trabajo va dentro de `withJobLock` (`lib/job-lock.ts`, `pg_try_advisory_lock` en un `Pool` propio): si otra réplica lo tiene, no se ejecuta.

## Módulos principales

| Módulo | Páginas (`src/app/(app)/`) | API | Servicios clave |
|---|---|---|---|
| **Entreno** | `training` (con `videos`, `talonamiento`, `tests`), `planning`, `goals` | `/api/training`, `/api/planning`, `/api/ai-plan`, `/api/routine` | `training/service.ts`, `training/throw-video*.ts`, `planning/plan-import`, `ai-plan/`, `rules/` |
| **Salud** | `recovery` (`manana`, `habits`, `domingo`, `health`, `women`, `fisio`, `wellbeing`) | `/api/recovery`, `/api/health` | `health/`, `recovery/` |
| **Nutrición** | `nutrition` (gasto, disponibilidad, informes, menús, alergias…) | `/api/nutrition`, `/api/ocr` | `nutrition/` |
| **Finanzas** | `finance` (`budgets`, `history`, `more`, `trips`, `savings`, `forecast`, `shared`) | `/api/finance` | `finance/ledger.ts`, `balances.ts`, `budgets-service.ts`, `forecast-service.ts`, `split-service.ts` |
| **Estudio** | `study` (`cards`, `modules`, `plan`, `exams`, `focus`) | `/api/study`, `/api/ai/*` | `ai/rag.ts`, `study/cards/`, `study/anki/`, `study/modules-service.ts` |
| **Entrenadora y clubes** | `coach` (`athletes`, `videos`, `cuotas`, `multi`), `clubs` | `/api/coach`, `/api/clubs`, `/api/shared` | `coach/`, `managed/`, `clubs/` |
| **Cuenta y administración** | `settings`, `admin`, `notifications` | `/api/account`, `/api/admin`, `/api/push` | `account/`, `privacy/`, `admin/` |

Escala (v3.29.0): 181 modelos Prisma, 406 ficheros `route.ts` y 133 páginas.

**Datos de cada módulo**
- **Entreno:** una sesión guarda cabecera + detalle (fuerza, técnica, pista) → `DailyLoad` (PMC) se rehace desde esa fecha → `refreshReadiness`. Los vínculos de la entrenadora pasan siempre por `resolveAthleteId`.
- **Salud:** el ciclo y la salud de la mujer van cifrados en la columna `data`; `RecoveryMetrics` alimenta el readiness (línea base de 60 días).
- **Finanzas:** cada movimiento son `Posting` que suman 0 (trigger `posting_balanced`); **los saldos se suman al leer** (`groupBy`/`$queryRaw`), no hay columna de saldo. Los presupuestos mensuales se versionan con `endDate`.
- **Estudio:** `StudyDocument` → cola → `DocumentChunk` (+ vector HNSW). Sobre el RAG (`searchChunks`/`sampleChunks`) cuelgan resumir/TDAH, micro-pasos, «Evaluar nivel», el Modo Juego y el manual en PDF. Las rutas de IA **no escriben** salvo al guardar de forma explícita; la corrección del Modo Juego es 100 % local.

## Decisiones de diseño

| Decisión | Por qué |
|---|---|
| **Finanzas en partida doble** (`posting_balanced`, un trigger en la BD) | Cada movimiento suma 0 entre sus líneas: el saldo no puede descuadrarse ni por un fallo de la app. |
| **PMC persistida por día** (`DailyLoad`) | Las gráficas y el readiness no recalculan años de sesiones en cada visita; se rehace solo desde la fecha que cambió. |
| **Umbrales versionados** (`ThresholdHistory`) | Cambiar el LTHR no reescribe la carga histórica. |
| **Cola en PostgreSQL** (pg-boss) | Reintentos y trabajo en segundo plano sin añadir Redis a un servidor casero. |
| **Sesiones JWT revocables** (`sessionVersion`) | Cambiar la contraseña o «cerrar sesión en todos» invalida los tokens ya emitidos. |
| **CSP con nonce por petición** (`src/proxy.ts`) | Sin `unsafe-inline` en los scripts: una inyección de HTML no ejecuta código. |
| **2FA TOTP con anti-reutilización** y secretos cifrados (AES-256-GCM) | Un volcado de la BD no basta para generar códigos, y un código ya usado no vale dos veces. |
| **Límites de intentos en la BD** (`RateLimitHit`, con respaldo en memoria) | Valen con varias réplicas y sobreviven a un reinicio; el de memoria queda solo como respaldo. |
| **Plan importado en tablas propias**, no como sesiones ocultas | Las versiones no elegidas no deben contar como día de entreno en nutrición, en el coach IA ni en los listados. |
| **Migraciones solo aditivas** | `update.sh` puede volver a la imagen anterior sin tocar la BD: la versión anterior funciona con el esquema nuevo. |
| **Migraciones cerradas con hash** (AT14) | Prisma no reaplica una migración ya registrada aunque cambie (v3.6.1/v3.6.2): un hash vigilado por test es más barato que otra reparación. Ver § Migraciones. |
| **Copias cifradas con clave pública** (age) | El servidor no puede leer sus propias copias: si lo roban, las copias no sirven. |
| **Datos del ciclo cifrados y fuera de la IA** | Dato de salud de categoría especial: AES-256-GCM en la BD, la IA solo genera una «versión suave» genérica y la app decide en local cuándo proponerla. |
| **Enlaces públicos con token, no cuentas para terceros** | El .ics y el informe para la entrenadora funcionan sin cuenta: token de 32 bytes con hash en la BD, caducidad o revocación, límite por IP y contenido mínimo. |
| **Umbrales en «Mis reglas», no en el código** | El repositorio es público: ningún dato personal (peso, RM) se fija en el código; vienen valores genéricos editables. |
| **Repositorio público sin datos personales** | Tests con datos sintéticos (PDF y FIT generados en el propio test); los datos reales solo entran por la app. Ver [`SECURITY.md`](../SECURITY.md). |

## Dónde está cada cosa

| Ruta | Contenido |
|---|---|
| `src/lib/managed/` | Fichas de atletas sin cuenta: planes, cuotas, seguimiento, enlaces, reclamar y privacidad |
| `src/lib/training/` | Motor de carga, vídeo de lanzamientos y medición, superseries, discos, talonamiento, importar del reloj, plantillas, temporizador, tabla de RM y %RM → kg, registrar desde el plan, 3 mejores por implemento; v1.6: kg del día (`autoreg.ts`), análisis de jabalina, temporadas, prehab y fatiga por zona; v1.7: diario técnico, comparador, simulador de intentos, combinadas, récords por categoría e importar calendario (`competition-tools.ts`) |
| `src/lib/planning/` | Agenda del calendario, `plan-import/` (lector de PDF, versiones, servicio), cumplimiento, competición y calendario .ics; v1.6: afinamiento, recolocar y semanas tipo (sugerencias que no tocan el plan sin confirmar) |
| `src/lib/ai-plan/` · `src/lib/routine/` | Crear planificación con IA: cuestionario, prompt, validación, expansión a días, ajustes y seguimiento · v1.7: rutina del cuestionario sin IA (perfil, PAR-Q, generador y proyección de progreso) |
| `src/lib/rules/` | «Mis reglas»: preferencias y motor de avisos (control rápido, peso, VFC, lanzamientos, vídeo, sensaciones) y semáforo del día |
| `src/lib/health/` | Ciclo menstrual y salud de la mujer (cifrado), patrón y predicción aprendida, salud ósea, anticoncepción y menopausia, enlaces para médica, fisio e informe anual, «entreno sola» |
| `src/lib/report/` | Informe de solo lectura para la entrenadora |
| `src/lib/finance/` | Contabilidad, presupuestos, importar extractos, viajes (con huso), plazos, metas, previsión, patrimonio, suscripciones detectadas y gastos compartidos; v1.7: presupuesto de temporada, justificantes y subidas de precio; v2.5: `balances.ts`, `budgets-service.ts`, historial editable y selector de cuenta |
| `src/lib/ai/` | Proveedores de IA por usuario (`provider.ts`, `credentials.ts`), RAG, flashcards, coach semanal, redacción sin recuperación (`recovery-redact.ts`) |
| `src/lib/clubs/` · `src/lib/coach/` · `src/lib/log.ts` | Clubs y cuotas, panel del club · panel de la entrenadora, varias atletas y «qué pasa si» · registro JSON con lista blanca |
| `src/lib/security/` · `src/lib/auth/` · `src/lib/privacy/` · `src/lib/files/` | 2FA, auditoría encadenada, cifrado y rotación de claves, CSP · sesión, permisos del coach, Argon2id y llaves de acceso · consentimientos, derechos, limitación y conservación · ficheros cifrados (fotos y justificantes) |
| `src/lib/push/` · `src/lib/jobs/` · `src/lib/scheduler.ts` | Notificaciones (push y, desde la v1.10, Telegram) · cola · tareas programadas |
| `src/lib/telegram/` · `src/lib/strava/` | v1.10 · Vincular Telegram con código y sondeo del bot · OAuth, sincronización y la política que deja fuera de la IA y del coach lo que llega de Strava (`policy.ts`) |
| `prisma/` | Esquema, migraciones, seed y `scripts/user-admin.ts` |
| `deploy/` · `scripts/update.sh` | Copias, fail2ban · actualizar con vuelta atrás |
| `src/lib/recovery/` · `src/lib/nutrition/` · `src/lib/study/` | Readiness, importaciones (CSV, Apple Health), antropometría, citas y suplementos, bienestar y fotos de lesión · OpenFoodFacts y catálogo local, micronutrientes, foto de la comida y plan con IA (v1.10), agua, cocina (recetas, compra, comida de competición, plan semanal), sudoración y calendario de suplementos · horario, pomodoro, hábitos, plan hasta el examen, notas, tarjetas (FSRS, huecos, imagen, Anki), voz y mapa mental, trabajos y franjas; v2.5: asignaturas y ruta (`modules-service.ts`), resumen TDAH, micro-pasos, cuota, «Evaluar nivel», Modo Juego (`quest*.ts`) y manual PDF (`practical-manual.ts`, `pdf-render.ts`) |
| `src/lib/offline/` · `src/lib/account/` · `src/lib/demo/` | Bandeja sin conexión (IndexedDB: sesiones, agua, hábitos y comidas) · exportar, restaurar y borrar la cuenta · cuentas demo con datos sintéticos |
| `src/lib/goals/` · `src/lib/review/` · `src/lib/admin/` | v1.8 · Objetivos (progreso puro + servicio) · revisión semanal · uso local, errores del servidor, integridad, aviso de copias y de versión nueva |
| `src/lib/share*.ts` · `public/sw.js` | v1.8 · Compartir con Atlenza: el service worker guarda lo compartido en Cache Storage y `/share` propone el destino |
| `src/lib/admin/backup-*.ts` | Copias: listar, descargar y subir a Google Drive |
| `e2e/` | Recorridos en Chromium (un script por bloque; grupos por versión en `scripts/dev/e2e.sh`) |

## Auditoría de rendimiento (27/10/2026)

Auditoría **estática** (lectura del código, sin medir): los impactos son estimaciones por forma de la consulta, no tiempos. **Resueltos en Optimización B1 (marcados ✅):** O1, O2, O6, O7, O8 (objetivos/material; resumen diario en v2.8.0 B4), O9 (v2.8.0 B4), O12. **Después:** O3, O5, O10, O11, O13, O15, O17 y O18 (revisado en el código el 27/12/2026). Siguen abiertos O14 y O16 en parte y lo que cada fila de la Fase 4 dice que se omitió; el plan de ataque resumido está en [`estado-historico.md`](estado-historico.md) § Plan de Optimización. Los IDs `O1…` son los mismos en ambos documentos. Antes de arreglar cada uno hay que **medir** (contar consultas como en el B5 de la v2.5; TTFB en `ttfb-v2-4.md`).

### Fase 1 · Backend de alto impacto
| ID | Dónde | Problema | Arreglo propuesto |
|---|---|---|---|
| O1 ✅ | `lib/ai/rag.ts:190-194` | Un `UPDATE` por chunk (en serie, dentro de una transacción de 120 s). Un libro de 15 MB son ~13 000 chunks: miles de idas y vueltas y riesgo de caducar. | Una sola sentencia `UPDATE … FROM unnest(ids, vectores)`; igual para el `createMany` previo. |
| O2 ✅ | `lib/ai/rag.ts:229-236` | La búsqueda filtra por `userId` y `embedModel` **después** del índice HNSW global; sin `hnsw.iterative_scan` (no figura en el repo) con muchas usuarias puede devolver menos de *k* resultados o ninguno. | En transacción: `SET LOCAL hnsw.iterative_scan = relaxed_order` (y `ef_search`); o copiar `embedModel` a `DocumentChunk` para quitar el `JOIN`. |
| O3 ✅ (120 s, `TIMEOUT_MS`) | `lib/ai/provider.ts:175-211` | El SDK de Gemini (`generateContent`, `embedContent`) no tiene tiempo límite; `postJson` sí (90 s). Una llamada colgada bloquea la petición o el único trabajador de ingesta hasta 15 min. | `httpOptions.timeout` / señal de aborto en el SDK. |
| O4 ✅ | `account/restore.ts:96-103`, `strava/service.ts:128-140`, `recovery/hrv-import-service.ts:24-32`, `training/service.ts:446-527` | Cada sesión creada rehace la serie de carga desde su fecha hasta hoy y luego `refreshReadiness` **día a día** (3 lecturas + 1 escritura por día, releyendo 60 días de base). Restaurar, importar Strava o un CSV de VFC multiplica sesiones × días. | Parámetro «sin recalcular» en el bucle y **un solo** recálculo desde la fecha más antigua; `refreshReadiness` en lote (leer todo una vez, calcular en memoria, escribir en bloque); upsert masivo en la VFC. |
| O5 ✅ (v2.7.0 B3) | `finance/bank-import-service.ts:79-97` | `createTransaction` por cada línea del extracto: ~6 consultas por línea (cuentas por defecto, recuentos, creación anidada); los duplicados se detectan capturando P2002. | Resolver cuentas y propiedad una vez, prefiltrar hashes (como ya hace `previewStatement`) y crear en lote en una `$transaction`. |

### Fase 2 · Portada y vistas de uso diario
| ID | Dónde | Problema | Arreglo propuesto |
|---|---|---|---|
| O6 ✅ | `ai/flashcards.ts:132-140` (`dueCounts`, portada) | Carga **todas** las tarjetas visibles con su repaso solo para contar las pendientes. | `COUNT` en SQL con `LEFT JOIN` a `FlashcardReview`, agrupado por mazo (existe el índice `(userId, dueAt)`). |
| O7 ✅ | `finance/service.ts:303-311` (`budgetsStatus`, portada) | Un `posting.aggregate` con 3 tablas por cada presupuesto activo. | Un `groupBy` por ventana de periodo, como ya hace `monthlyBudgetView` (`budgets-service.ts:26`). |
| O8 ✅ (objetivos, material y resumen diario; este último en v2.8.0 B4: 1+3N → 3 consultas) | `goals/service.ts:43-48`, `training/equipment-service.ts:17-47`, `scheduler.ts:154-158` | Una consulta por objetivo (hasta 50, también los terminados) y por material (incluido el retirado); el resumen diario reexplora cada hora a quien no tiene nada que avisar. | Calcular solo lo abierto, agrupar por tipo y guardar la clave `digest:` aunque no haya aviso. |
| O9 ✅ (v2.8.0 B4: sondeo de `/api/ai/documents/status`) | `components/study/documents-panel.tsx:51-55` + `app/(app)/study/(index)/page.tsx:32-45` | Mientras un apunte está PENDING/PROCESSING se hace `router.refresh()` **cada 3 s**: cada vez se ejecutan `aiAvailable` + 7 consultas (incluida la suma de cuota) de las 8 pestañas. | Sondear un endpoint pequeño de estado y refrescar solo si cambia; cargar los datos por pestaña (`?tab=` ya se lee). |

### Fase 3 · Índices (irían en la migración de la versión siguiente; solo aditivos)
La migración `v2_5_features` ya añadió `@@index([userId])` en nueve modelos (StudyModule, StudyTopic, CalendarFeed, HabitLog, PlanFeedback, PrehabLog, ReturnProtocol, RoutineTest, SharedReport) más `StudyTopic(moduleId)` y `StudyDocument(moduleId)`. Quedan sin cubrir:

| ID | Modelo / consulta | Índice |
|---|---|---|
| O10 ✅ (v2.9 B1) | `SessionComment`: `athleteId IN` (`coach/overview.ts:26`), `athleteId OR authorId` (`account/service.ts:169`) | `@@index([athleteId])`, `@@index([authorId])` |
| O11 ✅ (v2.9 B1) | `SecurityEvent` / `NotificationLog`: limpieza horaria por fecha (`scheduler.ts:95-96`) hoy recorre la tabla entera | `@@index([createdAt])`, `@@index([sentAt])` |
| O12 ✅ | `DocumentChunk`: `to_tsvector('spanish', content)` calculado por fila en cada consulta (`rag.ts:240-248`), sin GIN | Columna generada `tsv` + índice GIN |
| O13 ✅ (v2.9 B1) | `FoodProduct`: `contains` insensible (`ILIKE '%w%'`, `nutrition/service.ts:44-49`) que los btree no sirven | `pg_trgm` GIN en `name` y `brand` (requiere la extensión) |
| O14 *(quedan estos; `PersonalRecord` y `TrashItem` ya tienen índice)* | `TrainingCycle(parentId)`, `FinancialTransaction(tripId/subscriptionId)`, `Subscription(accountId)`, `TrainingSession(userId, startedAt)` | Uno por consulta; prioridad baja |

### Fase 4 · Menores y de frontend
| ID | Dónde | Nota |
|---|---|---|
| O15 ✅ (Optimización B2) | `components/study/micro-steps-panel.tsx:93-105` | Un `setInterval` de 1 s hace `setNow` en un componente padre de ~260 líneas: todo el panel se repinta cada segundo. Mover la cuenta atrás a un hijo `<Countdown>` que posea el intervalo (`pomodoro.tsx:89` y `rest-timer.tsx:134`, 250 ms, son más pequeños). |
| O16 *(hecho en Finanzas y Nutrición, v2.11 B3; hoy hay 218 usos en total)* | ~162 `router.refresh()` en ~50 componentes | Cada mutación vuelve a pedir el árbol de la página. Revalidación dirigida u estado local optimista para cambios pequeños. |
| O17 ✅ (v2.11 B3: cola acotada, no pool) | `study/pdf-render.ts:11-44` | Una cola global: un PDF a la vez para todas, y el manual de 4 pasadas se intercala con los de otras. Pool de 2–3 contextos y pasadas del mismo manual juntas; `doc.destroy()` en `pageTexts`. |
| O18 ✅ (v2.7.0 B1) | `ai/llm.ts:20-43`, `guard.ts:13-15`, `rag.ts:280-303` | Cada llamada a la IA relee y descifra la credencial (`askStudyQuestion`: 3 lecturas, 2 descifrados). Resolver el cliente una vez por petición. |
| O19 *(omitido en v2.11 B4-A: sin embeddings con IA local)* | `rag.ts:227`→`240`, `provider.ts:206-211` | La búsqueda por texto espera al embedding aunque solo necesita la etiqueta (`Promise.all`); los lotes de 100 embeddings van en serie (concurrencia 2–4). |
| O20 *(hecho en v2.11 B4-A)* | `study-quest.ts:23-36`, `flashcards.ts:43-50`, `study-adapt.ts:64-70` | Cargan todos los chunks para quedarse con una muestra (`sampleChunks`); muestrear en SQL. |
| O21 *(hecho en v2.11 B4-A)* | `admin/metrics.ts:98-106` | `flushMetrics` (cada 5 min) hace un upsert por (minuto, ruta) de toda la ventana de 60 min aunque no haya cambiado. Volcar solo lo modificado, en un `INSERT … ON CONFLICT`. |
| O22 *(hecho en parte en v2.11 B4-B: temporada y viajes; `listAccounts` ya usaba `groupBy`; `implementBestsFor` omitido)* | `training/implement-bests-query.ts:13`, `finance/service.ts:442-469`, `trips-service.ts:13-20`, `season-service.ts:23-27` | Cargan todo el histórico (sin `take`) y suman en JS; usar `ROW_NUMBER()` / `groupBy` por transacción. `listAccounts` recorre todos los apuntes de la usuaria en cada visita a `/finance` (aceptable hoy; valorar columna de saldo en caché si crece). |
| O23 *(hecho en parte en v2.11 B4-B: atletas en paralelo; reescritura de días omitida)* | `planning/plan-import/service.ts:226-270`, `planning/manual-plan.ts:131-203`, `coach/multi-plan.ts:104-125` | Reescriben todos los días aunque cambie uno; ~10 consultas por atleta en serie (agrupar con `userId IN (…)` como `club-panel.ts`). |
| O24 *(omitido en v2.11 B4-B: prompts < 1024 tokens, no se cachearían)* | Sin caché de prompts | Los prompts de sistema fijos se reenvían enteros; la ruta Anthropic no usa `cache_control`. |
| O25 *(cuota hecha en v2.11 B4-B con candado por usuaria; ingesta de una en una omitida)* | `rag.ts:59-64`, `queue.ts:68` | `assertQuota` comprueba y luego inserta sin bloqueo (subidas paralelas pueden pasarse del tope); la ingesta es de una en una para todo el servidor (`localConcurrency` 2 o límite por usuaria). |

**Sin hallazgo:** los gráficos ya cargan con `next/dynamic` (`components/charts/lazy.tsx`); Playwright y `unpdf` son solo de servidor; no hay *context providers* con `value={{…}}`; los saldos de cuentas y el flujo de caja ya se agregan en SQL.
