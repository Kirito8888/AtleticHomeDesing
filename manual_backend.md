# Atlenza — Manual del backend

Estado: **v3.29.0**. Arquitectura, autenticación, flujos de datos, matemáticas de carga, IA, referencia de la API y pruebas.
Visión de conjunto en [`docs/arquitectura.md`](docs/arquitectura.md); despliegue en [`manual_docker_debian.md`](manual_docker_debian.md).

---

## 1. Arquitectura

```
Navegador (PWA, Next.js App Router)
  │  Server Components ──► servicios (src/lib/*) ──► Prisma ──► PostgreSQL 17 + pgvector
  │  Client Components ──► API REST (src/app/api/**/route.ts) ──► servicios
  │
  └─ proxy.ts (antes "middleware"): firma y caducidad de la sesión + CSP con nonce (sin BD)
```

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Páginas | `src/app/(app)/**/page.tsx` | Server Components: leen los servicios directamente, sin pasar por HTTP |
| Formularios | `src/components/**` | Client Components: escriben vía API y luego `router.refresh()` |
| API REST | `src/app/api/**/route.ts` | Validación con zod, autenticación y llamada al servicio |
| Servicios | `src/lib/{training,nutrition,finance,ai}/service.ts`, `rag.ts`, `coach.ts`… | Lógica de dominio con acceso a BD |
| Lógica pura | `tss.ts`, `strength.ts`, `pmc.ts`, `readiness.ts`, `ledger.ts`, `chunking.ts`, `fsrs.ts`, `openfoodfacts.ts` | Sin BD ni red, con tests unitarios (`npm test`) |
| Datos | `prisma/schema.prisma`, `prisma/migrations/` | 181 modelos y 48 migraciones (solo aditivas; las cerradas llevan su hash); la inicial incluye SQL manual (HNSW y trigger contable) |

### Convenciones transversales

- **Errores.** Todos los handlers pasan por `route()` (`src/lib/api.ts`), que traduce cada tipo de error a un código HTTP:

  | Error | Respuesta |
  |---|---|
  | `ZodError` | 400 con `details[]` |
  | `ApiError` | su propio código |
  | Prisma `P2002` | 409 |
  | Prisma `P2025` | 404 |
  | Prisma `P2003` | 400 |
  | Cualquier otro | 500 (se registra en el log) |
- **Fechas.** Las columnas `@db.Date` se manejan como medianoche UTC (`src/lib/dates.ts`). "Hoy" se calcula en `Europe/Madrid`.
- **Dinero.** Siempre en céntimos de EUR (`Int`), nunca en coma flotante. `toCents("12,50") = 1250`.
- **Unidades.** Distancia en metros, tiempo en segundos, carga en kg y peso de implementos en gramos.
- **Entorno.** `src/lib/env.ts` valida las variables. La IA del servidor (`GEMINI_API_KEY`) y OpenFoodFacts son opcionales: si faltan, sus endpoints devuelven 503 (o usan la IA propia de cada usuario) en vez de impedir el arranque.
- **Cliente Prisma perezoso** (`src/lib/prisma.ts`). Se crea en el primer uso, no al importar. Así `next build` funciona sin `DATABASE_URL`, que no debe estar en la imagen Docker.

---

## 2. Autenticación y permisos

- **Auth.js v5** (`src/auth.ts`, configuración común en `src/auth.config.ts`): contraseña y llaves de acceso (WebAuthn). Sesiones **JWT de 7 días**.
- **Contraseñas** con **Argon2id** (`src/lib/auth/scrypt.ts`); los hashes scrypt antiguos se aceptan y se rehacen al entrar. Con un email inexistente se verifica un hash ficticio.
- **2FA TOTP** y códigos de recuperación. ADMIN y COACH sin 2FA ni llave, pasada `STAFF_2FA_REQUIRED_FROM`, solo pueden configurarla (403 `second_factor`).
- **Registro cerrado por defecto** (`ALLOW_REGISTRATION=false`): solo el primer usuario de una instalación vacía. El resto, con `npm run user -- create`, invitación o enlace de ficha.
- **Proxy** (`src/proxy.ts` + `src/auth-proxy.ts`): solo comprueba firma y caducidad del token, sin BD. Rutas públicas de página: `/login`, `/register`, `/reset`, `/reclamar`, `/offline`, `/legal`.
  La **revocación** (`sessionVersion`, suspensión, cuenta borrada) se comprueba en `currentSession` (layout de la app y páginas) y en `requireUser` (API).
- **`requireUser()`** (todas las rutas `/api` con sesión) aplica, en este orden: 401 sin sesión; 403 `terms_required` en escrituras sin las condiciones vigentes; 403 `second_factor`; 429 por el tope de escrituras; 403 `health_consent` en rutas de salud.
  `route()` (`src/lib/api.ts`) además rechaza las escrituras con un `Origin` ajeno.
- **Límites** (`src/lib/rate-limit-db.ts`, tabla `RateLimitHit`, con respaldo en memoria). Las cifras están en `LIMITS` (`src/lib/rate-limit.ts`). Los principales:

  | Qué | Límite |
  |---|---|
  | Inicio de sesión fallido (email+IP) | 5 en 15 min cierran esa IP |
  | Inicio de sesión fallido (email, cualquier IP) | retraso creciente y, con 20 en 15 min, solo entran dispositivos ya conocidos |
  | Registro | 5 / h por IP |
  | Re-autenticación y 2FA | 5 / 15 min |
  | IA: chat · subida · generar | 60 · 10 · 10 / h |
  | Exportaciones | 5 / h |

- **Roles:** `ATHLETE`, `COACH`, `ADMIN`. El ADMIN no tiene atajo a los datos de nadie.
- **Entrenadora y atleta** (`CoachAthlete`, clubes por `OrgMember`): ámbitos `LOAD`, `SESSIONS`, `RECOVERY`, `PLANNING`, `REPORTS`, `NUTRITION` y el permiso `canPlan`.
  `RECOVERY` y `NUTRITION` nunca nacen marcados y piden consentimiento expreso (`COACH_RECOVERY`, `COACH_NUTRITION`).
  **`resolveAthleteId()`** (`src/lib/auth/session.ts`) es la única puerta hacia datos de otra persona: vínculo activo, sin limitación del tratamiento, ámbito pedido y, para escribir, `canPlan`.
- **Finanzas y Estudio no se comparten** por ese camino. Los mazos se comparten aparte y los menús y alimentos van por copia.
- **Salud:** nada se guarda sin el consentimiento `HEALTH` en su versión vigente (`HEALTH_CONSENT_VERSION`); retirarlo borra la salud (`src/lib/privacy/health-erase.ts`).
- **Cabeceras** (`src/proxy.ts`, `src/lib/security/csp.ts`): CSP con *nonce*, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`.
- **Derechos sobre los datos** (`src/lib/account/`): exportar en JSON (guiada por módulos) y CSV; borrar la cuenta (contraseña y «ELIMINAR»); restaurar en una cuenta vacía.

---

## 3. Flujos de datos por módulo

### 3.1 Entrenamiento

```
POST /api/training/sessions
  └─ createTrainingSession()                       src/lib/training/service.ts
       ├─ umbrales vigentes en la fecha            thresholdsAt()
       ├─ derivados: ritmo, tonelaje, e1RM por serie, mejor marca técnica
       ├─ computeSessionTss()                      src/lib/training/tss.ts
       ├─ INSERT cabecera + detalle 1:1 (track | technical | strength) en una transacción
       ├─ detectPersonalRecords()                  marca técnica por prueba+implemento, 1RM por ejercicio
       └─ recomputeDailyLoads(desde la fecha)      PMC
```

- **Una sola cabecera.** `TrainingSession` guarda fecha, tipo, duración, RPE de sesión, `tss` y `tssMethod`. El detalle va en `TrackSession` / `TechnicalSession` / `StrengthSession`. CTL/ATL salen de una única serie, sin `UNION`.
- **Sesiones planificadas.** Con `status=PLANNED` no suman carga ni generan marcas personales.
- **Umbrales versionados.** `ThresholdHistory` guarda FCmáx, FC de reposo, LTHR, ritmo umbral y CSS, cada uno con `effectiveFrom`. Cada sesión usa los umbrales de su fecha, así que actualizar el LTHR no reescribe el histórico.
- **Al borrar una sesión** se borran sus marcas personales y se recalcula la PMC desde su fecha.
- **Editar** (`PATCH /api/training/sessions/[id]`, página `/training/[id]/edit`): mismo cuerpo que el POST. `updateTrainingSession()` sustituye la sesión **conservando el id** dentro de una transacción (borra sus marcas, la sesión y el detalle y los recrea), redetecta marcas y recalcula la PMC desde la fecha más antigua entre la original y la nueva. Desde la v1.4 las sesiones `MIXED` (fuerza + técnica + pista) también se crean y editan desde el formulario («Sesión mixta»).
- **Repetir la última sesión de fuerza:** `/training/new?repeat=strength` precarga ejercicios, series y pesos con fecha de hoy (`sessionToFormInitial()`, `src/lib/training/form-initial.ts`).
- **Recalcular TSS** (`POST /api/training/recompute`, botón en Ajustes): recalcula el TSS de las sesiones completadas con los umbrales vigentes en el día de cada una (respeta el TSS manual) y rehace la PMC.

### 3.1b Planificación importada (PDF «día a día»)

```
POST /api/planning/import (multipart: zip o PDF)          src/app/api/planning/import/route.ts
  └─ parsePlanUpload()                                      src/lib/planning/plan-import/files.ts
       ├─ pdfsFromZip()    fflate, solo .pdf, ≤ 40 entradas, ≤ 60 MB descomprimidos (anti zip bomb)
       ├─ pdfLines()       unpdf/pdf.js: cada trozo con x, y y tamaño de letra   extract.ts
       └─ parsePlanPdf()   máquina de estados sobre líneas (pura, con tests)      parse.ts
  ├─ sin ?commit=1 → previewPlanImport(): altas / cambios / sin cambios / retirados / ya hechos
  └─ con ?commit=1 → commitPlanImport(): una transacción por bloque             service.ts
       ├─ ciclos: MACRO «Temporada AAAA-AA» · MESO por bloque (fase deducida del nombre) · MICRO por semana activa
       ├─ PlanMeso (intro, semanas, anexos, versiones) + PlanDay (contenido estructurado por día)
       └─ materialize(): sesiones PLANNED solo de la versión activa + competiciones en CalendarEvent
```

- **Cómo lee el PDF.** Las columnas de las tablas se cortan por la x de la cabecera «Ejercicio | Series × reps | %RM / carga | RIR | Desc. | Cómo lo hago», no por espacios. Una fila nueva empieza cuando hay texto en la columna «Ejercicio» y el salto vertical supera ~12 pt; si no, es la continuación de la celda. Una tabla que sigue en la página siguiente (cabecera repetida) se une a la anterior, y la fila partida por el salto de página también. Cabecera y pie de página (bandas de 45 pt) se descartan. Desde «Anexo X» todo va a `annexes`.
- **Versiones.** El código del día dice la versión: `A·S1` (A), `A·S2-V` (A, subvariante V), `S2·A` o `S1·sáb` (día de competición), `C·D−5` (rama, 5 días antes de la competición). Las opciones elegibles son las «hojas» (`A-V`, `A-S`, `B`…); elegir `A-V` activa también los días `A`. Por defecto: `B` si el bloque tiene «VERSIÓN A/B», `N` (plan normal) si hay rama, si no la primera. Los días relativos (D−n) necesitan la fecha de la competición (`anchorDate`).
- **Por qué PlanDay y no sesiones ocultas.** Las versiones no activas no deben sumar en nutrición (día de entreno), en el coach IA ni en los listados. Solo la versión activa existe como `TrainingSession`; cambiar de versión crea y retira sesiones `PLANNED`.
- **Reimportar** (versión nueva del PDF): la clave `meso|variante|fecha|orden` es estable. Los días cambiados actualizan su sesión si sigue `PLANNED`; las sesiones hechas u omitidas nunca se tocan (siguen enlazadas al día para ver el plan). Los días que desaparecen retiran su sesión planificada.
- **`PlanDay.sessionId` sin clave foránea**, a propósito: editar una sesión la borra y la recrea con el mismo id dentro de una transacción.
- **Privacidad.** Los PDF no se guardan: se leen en memoria. El plan entra en la exportación de datos (`planning.importedPlan`) y se borra con la cuenta (cascada).

### 3.1c Del plan al entreno (v1.4)

- **Tabla de RM** (`OneRepMax`: `name`, `nameKey` normalizado, `kg`, `perHand`, `source` MANUAL|PLAN|TEST|APRE, `effectiveFrom`): la vigente es la última por `nameKey`. `rmsFromPlan()` lee el anexo «Mi tabla de RM» del plan importado (`parseAnnexRms`, `src/lib/training/rm.ts`).
- **%RM → kg:** `loadToKg()` solo convierte cargas que son %RM (`isRmLoad`: excluye «≥95 % de esfuerzo», «40 % de 88 %», velocidades) y redondea al `kgStep` de Mis reglas. `annotateKg()` añade `row.kg` a las filas del día al pintarlo (no se guarda: si cambia la RM, cambian los kg).
- **Enlace plan → catálogo:** por nombre normalizado; si no hay coincidencia, el usuario elige una vez y queda en `ExerciseAlias` (`key` → `exerciseId` o `rmKey`).
- **Registrar desde el plan:** `planToBlocks()` (`plan-to-form.ts`) convierte la tabla del día en bloques del formulario (series × reps, kg, rampas como calentamiento); lo que no se puede leer se avisa, no se inventa.
- **Serie de test:** Epley `kg × (1 + reps/30)`; `testDecision()` propone actualizar solo si cambia ≥ `rmTestThreshold`. **APRE** 3/6/10 (`apreAdjust`).
- **Cumplimiento:** `compliance()` (`src/lib/planning/compliance.ts`) por semana sobre los días que ya tocaban.

### 3.1d Motor de reglas: «Mis reglas» (v1.4)

```
rulesToday(userId, día)                                      src/lib/rules/rules-service.ts
  ├─ getPrefs()           AthleteProfile.prefs → readPrefs() (valores por defecto genéricos)   prefs.ts
  ├─ loadRuleInputs()     63 días de RecoveryMetrics (control rápido, peso, grasa, VFC),
  │                       sesiones técnicas de lanzamiento (intentos; competición sin intentos = 6; vídeo)
  │                       y sensaciones de las sesiones de los últimos 7 días
  └─ evaluateRules()      puro y con tests                                                    engine.ts
```

- **Semanas ISO** (lunes). Tope de lanzamientos = `throwCapRatio` × media de las 4 semanas anteriores, solo si al menos 3 de ellas tienen lanzamientos (si no, es una «vuelta a lanzar» y el tope no tiene base).
- **VFC:** media de la semana (≥ 3 mañanas) frente a la media de las semanas anteriores; aviso fuerte solo si además baja el salto o el squeeze supera el umbral, si no, nota informativa.
- **Peso y grasa:** medias semanales; dos semanas subiendo ≥ `weightGainWeekKg`, cambio ≥ `weightBlockKg` en ~4 semanas y mínimo personal opcional.
- **Vídeo contado:** % de lanzamientos revisados con el codo estirado / la cabeza estable, dos semanas seguidas por debajo de `videoMinPct`.
- Los avisos se muestran en Inicio, en la sesión planificada de hoy y en el día del plan de hoy. Son pautas de prudencia, no diagnósticos.

### 3.1e Enlaces públicos con token (v1.4)

`/api/calendar/ics/[token]` (calendario) y `/api/report/[token]` (informe para la entrenadora) no exigen sesión, a propósito:

- token de 32 bytes aleatorios (`src/lib/security/share-token.ts`); en la BD solo su SHA-256 (`CalendarFeed.tokenHash`, `SharedReport.tokenHash`);
- formato validado antes de consultar, 404 si no existe, caducó (informe: 7 días) o se revocó;
- límite por IP (`calendarFeed`, `sharedReport`: 60/hora);
- **contenido mínimo:** el .ics lleva títulos, fechas y lugar (sin «(versión suave)», que podría delatar síntomas); el informe, planificado/hecho, lanzamientos, marcas y controles deportivos. Nunca ciclo, peso, VFC, notas ni nutrición; molestias solo con `includeInjuries`;
- el informe es HTML sin JavaScript con `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`;
- `src/test/api-auth.test.ts` lista estas rutas y comprueba que limitan peticiones.

### 3.1f Salud, carga y plataforma (desde la v1.5)

**Salud de la mujer** (`src/lib/health/women.ts` puro, `women-service.ts`):
- `WomenHealth` (ajustes) y `HealthLog` (cribado, analítica, suelo pélvico, semana de descanso) guardan el contenido **cifrado** con `sealJson` (AES-256-GCM, `DATA_ENCRYPTION_KEY` o `TOTP_ENCRYPTION_KEY`); en claro solo la fecha del registro. El tipo de registro va dentro del cifrado.
- Disponibilidad energética = (kcal ingeridas − kcal del ejercicio) / kg MLG, media de los días con comida registrada en 7; kcal del ejercicio ≈ (MET − 1) × peso × horas con MET = 2 + 0,8·RPE (entre 3 y 11; se descuenta el gasto en reposo). Sin peso o sin % de grasa, o con < 4 días de comida, devuelve «sin datos» en vez de estimar.
- El cribado de RED-S son 8 preguntas orientativas inspiradas en los dominios del LEAF-Q (no el cuestionario validado). Las fases posparto siguen Goom 2019 (tiempo + síntomas + tests de carga e impacto).
- **Nunca** entra en los prompts (`ai/data-ai.ts`, `ai-plan`, coach semanal), ni en `/api/report/[token]`, el `.ics` o las rutas del coach (`resolveAthleteId` no da acceso a estas tablas). Lo cubren `women.int.test.ts` y `v15.int.test.ts`. Modo embarazo/posparto: `generateAiPlan` lo rechaza y `getDashboard` filtra los avisos de peso, grasa y lanzamientos.

**Carga y recuperación:**
- `training/load-metrics.ts`: monotonía y strain de Foster (media/DE de la carga sRPE diaria de 7 días; strain = carga semanal × monotonía);
- `recovery/wellness.ts`: índice tipo Hooper (4–20) y deuda de sueño;
- `recovery/return-protocol.ts`: fases con criterios; con un protocolo activo, `evaluateRules` cambia los avisos de carga por el de la fase;
- `recovery/hrv-import.ts`: CSV con mapeo guardado en prefs.
- Las condiciones (`weather.ts`) se piden a Open-Meteo con timeout de 5 s, solo con las coordenadas de la pista y fuera de la petición de guardado; `LIFEOS_NO_WEATHER=1` las desactiva (tests).

**Entreno:**
- `vbt.ts`: regresión lineal carga-velocidad → RM estimada a la velocidad mínima (`vbtMvt`);
- `plan-vs-done.ts`;
- `physical-tests.ts`;
- `move-service.ts` (mueve también el `PlanDay` enlazado y avisa con `throwMinHours`);
- `planning/manual-plan.ts` (plan `MANUAL` que se activa con el mismo `activateAiPlan`).

**IA:** `ai/data-ai.ts` construye un resumen numérico de entrenos (sin salud, ciclo, notas ni nombre) para «pregunta a tus datos»; `voiceToDraft` usa la IA del usuario solo con consentimiento y una IA disponible y, si no, el parser local `voice-parse.ts`. Límite `aiChat`.

**Estudio** (`study/schedule.ts`, puro): clases semanales con validez y exámenes; `examClashes` marca sesiones planificadas el día del examen o la víspera; `studyWeek`; `habitStreak` (la racha de ayer sigue viva hasta que acaba hoy).

**Plataforma:**
- `finance/sport.ts → sportBalance`: ingresos frente a gastos deportivos por año, y la previsión del año en curso a partir del día 30.
- `training/equipment*.ts`: usos = lanzamientos de jabalina con ese `implementWeightG` desde la compra (una competición sin intentos cuenta 6), sesiones (clavos: técnica/pista/mixta; zapatillas: todas) + `extraUses`; desgaste = el mayor entre usos y meses; 80 % avisa, 100 % pide reponer.
- `training/comments-service.ts`: acceso con `resolveAthleteId(…, "SESSIONS")`; si escribe el coach, push al atleta; si responde el atleta, push a los coaches que ya comentaron y siguen con permiso. Límite `comment` (60/hora). Solo el autor borra.
- `admin/status.ts`: `select 1`, tamaño de la BD, `_prisma_migrations`, estados de `pgboss.job`, `statfs(UPLOAD_DIR)`, último `BackupRun` (lo inserta `deploy/backup/backup.sh` con `psql`) y la última pasada del planificador. Nunca lanza: lo que no puede leer sale como `null`.

**PATCH parciales:** zod 4 aplica los `.default()` también dentro de `.partial()`. `parsePatchBody` (`lib/api.ts`) y `pickPatch` (`rules/prefs.ts`) devuelven solo las claves enviadas; úsalos en todo PATCH con un esquema con valores por defecto.

### 3.1g Fuerza, plan, estudio y viajes (desde la v1.6)

**Regla transversal: nada escribe en `PlanDay`, `PlanMeso` ni en las sesiones planificadas sin una acción explícita.** `planning/v16-plan.int.test.ts` comprueba que el plan queda idéntico tras pedir sugerencias de kg, afinamiento y recolocación.

**Mujeres** (`health/women-plus.ts` puro; cifrado con el patrón de la v1.5):
- `completedCycles` (21–45 días entre inicios); `learnedSymptomDays` = proporción de ciclos completos con síntomas en cada día del ciclo (hace falta `MIN_CYCLES = 3`; un día sin registro cuenta como «sin síntomas»). Sustituye a `symptomParts` en `predictedDays` y en la versión suave cuando hay datos.
- `cyclePerformance`: días con síntomas o regla registrados frente al resto (RPE, kg/RM, marca, readiness); media e IC 95 %; «clara» solo si los intervalos no se solapan.
- `boneScreen` y `ironWeek` sin dosis. Registro `BONE` dentro de `HealthLog` (cifrado).
- `health/health-report.ts`: `HealthReport` (hash del token, 7 días, revocable). `/api/shared/health/[token]` es pública, HTML sin JS con CSP estricta y límite por IP; descifra al servir. `MEDICAL` (ciclo, analíticas, cribados) o `PHYSIO` (molestias, vuelta, carga).
- `health/safety-service.ts`: `SafetyContact` (vínculo aceptado, patrón `CoachAthlete`) y `SafetyTrip` (nota y ubicación con `sealJson`). `runSafetyJob` corre cada 5 min en su propio temporizador y avisa una sola vez (`alertedAt`).

**Fuerza y plan:**
- `training/autoreg.ts → suggestKg`: 1RM del día = Epley con `reps + RIR` de la primera serie efectiva (o el perfil carga-velocidad desplazado a la serie de hoy); kg = `kgForReps(1RM, repsPlan + RIRplan)`, limitado a ±`autoregMaxPct` del kg planificado y redondeado a `kgStep` dentro del límite. Se guarda en `StrengthSet.suggestedKg` solo si se usa.
- `planning/taper.ts`: `taperSets` recorta series («3 × 5» −30 % → «2 × 5», nunca menos de 1); se guarda solo `PlanDay.taperPct` y `dayView` lo aplica al mostrar.
- `planning/reschedule.ts → rescheduleOptions`: hasta 3 días en el horizonte; descarta los que rompen `throwMinHours` y penaliza exámenes, días previstos con síntomas y días ocupados. Mueve con `move-service` solo al confirmar.
- `rules/daily-light.ts`: verde/ámbar/rojo con umbrales `light*` de prefs y la lista de motivos.
- `manual-plan.ts → saveWeekTemplate/applyWeekTemplate` (solo planes `MANUAL`), `training/seasons.ts`, `training/prehab.ts`, `training/zone-fatigue.ts`, `recovery/body-measures.ts`.

**Jabalina** (`training/javelin-insights.ts`, puro; con pocos datos lo dice):
- `cueStats`: media de las sesiones con cada clave frente a la media del mismo implemento.
- `implementEquivalence`: mediana de (mejor con un peso / mejor con el de referencia) en los meses con ambos.
- `conditionsEffect`: residuo = mejor de la sesión − media de las 5 anteriores con el mismo implemento, por viento y temperatura.
- `minimumStatus`: distancia con la mejor de la temporada y fecha estimada por la tendencia de 8 semanas.
- `competitionForecast`: mejor de entreno de las 3 semanas previas × la relación competición/entreno propia (≥ 2 competiciones), con margen.

**Salud y recuperación:** `recovery/apple-health.ts` lee `export.xml` por trozos en el navegador y solo envía totales diarios (sueño ≤ 16 h, FC en reposo media) a `/api/recovery/import/days`; la VFC de Apple (SDNN) se ignora. `recovery/health-admin.ts`: suplementos (nunca dice si algo está permitido) y citas; `runAppointmentReminders` avisa la tarde anterior.

**Cocina** (`nutrition/kitchen.ts`): `mealNow(minutos hasta la prueba)` elige el momento de `compMeals`; `shoppingFromFavorites` suma gramos por ingrediente y salta lo que ya está en la lista (una favorita con el nombre de una receta aporta sus ingredientes); `recipeMacros` por ingrediente y por ración.

**Estudio** (`study/exam-plan.ts`):
- `dayCapacity = studyDailyMin − clase/2 − studyTrainingCutMin` si hay sesión ese día.
- `planStudy` reparte por orden de examen (el más cercano primero, para que uno lejano no lo deje corto), bloque a bloque en el día más libre; la víspera de cada examen queda para ese examen. Lo que no cabe sale en `shortfall`.
- `generateExamPlan` borra solo los bloques pendientes desde hoy y descuenta los hechos.
- `tickStudyBlocks` se llama al guardar un pomodoro.
- `gradeAverage` pondera por créditos.
- `studyIcsEvents` expande clases y exámenes a 120 días con `madridToUtc` (horario de verano), solo con `icsStudy`.

**Finanzas** (`finance/trips.ts`): presupuesto por partidas en céntimos; gastado = suma de los gastos con `tripId` (dinero que sale de cuentas ASSET/LIABILITY, como el informe deportivo); `netCents = gastado − reembolsable`. Enlazar un gasto lo marca `sport` con la competición del viaje. `deadlineState` y `runDeadlineReminders` avisan desde `remindDays` antes, una vez por plazo y fecha.

**Plataforma:**
- `offline/outbox.ts` (IndexedDB) + `OutboxSync`: el formulario de sesión manda `clientId`; `createTrainingSession` busca el duplicado y, si dos envíos coinciden, captura el P2002 de `@@unique([userId, clientId])` y devuelve la existente.
- `account/restore.ts`: valida `lifeos-export/2`, exige cuenta vacía, recrea sesiones con `createTrainingSession` y vuelve a cifrar lo de salud con la clave del servidor.
- `coach/compare.ts`: carga 7 días, cumplimiento 14 y mejor marca 30, cada dato solo con su permiso.

### 3.1h Seguridad, privacidad y rutinas (desde la v1.7)

**Reglas transversales:**
- La rutina del cuestionario se guarda como **borrador** (`saveDraftPlan` con `source: "ROUTINE"`, códigos RT1, RT2…) y solo se activa con `activateAiPlan`.
- Todo lo de salud nuevo se cifra con `sealJson` o `sealBytes` (`security/data-key.ts`, `security/secret-box.ts`) y pasa por `ensureHealthConsent`.
- Nada de ello llega a `ai/*`, al coach ni a los enlaces compartidos.

**Seguridad:**
- `auth/scrypt.ts`:
  - Argon2id (`@node-rs/argon2`, m = 19 MiB, t = 2);
  - `verifyPassword` acepta `$argon2` y scrypt antiguo;
  - `needsRehash` hace que `auth.ts` vuelva a guardar el hash al acertar.
- `auth/passkey.ts`:
  - WebAuthn con `@simplewebauthn/server` 13;
  - retos de un solo uso en `WebAuthnChallenge` (5 min);
  - segundo proveedor Credentials `passkey` con su propio límite por IP;
  - eventos `PASSKEY_*`.
- `security/audit-chain.ts`:
  - `hash = HMAC(HKDF(AUTH_SECRET), prevHash | evento)`;
  - `recordEvent` encadena dentro de una transacción con `pg_advisory_xact_lock`;
  - `auditIntegrity` recorre la cadena;
  - `ALERTS` envía un push en los eventos sensibles.
- Rotación de claves:
  - `openAny` prueba la clave actual y la `*_PREVIOUS`;
  - `security/rotate.ts → reencryptAll` recifra filas (`CycleProfile`, `CycleLog`, `WomenHealth`, `HealthLog`, `WellbeingLog`, `SafetyTrip`, 2FA) y ficheros (fotos y justificantes);
  - es idempotente y va por lotes.
- `files/sealed-files.ts`:
  - ficheros por usuario en `UPLOAD_DIR/<usuario>/…` como `iv(12) | tag(16) | cifrado`, con modo 600;
  - en la BD solo la ruta relativa, con `userFile` protegido contra `..`;
  - `sniffFile` comprueba la firma real (JPEG, PNG, WebP, PDF);
  - borrar la cuenta borra la carpeta, y `purgeUser` hace lo mismo sin contraseña (demos).

**Privacidad:**
- `privacy/service.ts`:
  - `Consent` (propósito, versión y concedido o retirado, como historial);
  - `PrivacyRequest`;
  - `User.processingRestrictedAt`.
- `assertNotRestricted` corta:
  - `ai/guard.ts`;
  - `resolveAthleteId` (coach);
  - la creación de enlaces;
  - el servido de `.ics`, informes e informes de salud.
- `privacy/retention.ts`:
  - días por defecto, sobrescribibles con `RETENTION_*_DAYS`;
  - `pruneAuditJob` borra según ellos, y también las demo caducadas.
- `privacy/legal.ts`: páginas `/legal/*` desde `LEGAL_*` (en `PUBLIC_PATHS` del proxy).

**Rutinas** (`routine/`, puro salvo `service.ts`):
- `buildProfile`: nivel y arquetipo, bandas por test con cortes ajustados por edad y sexo, y `blocked` si hay PAR-Q.
- `project(key, base, nivel, días, semanas)`:
  - `base · (1 ± g·k·(1 − e^(−t/τ)))`, con `g = GAIN[nivel] · TEST_GAIN[test] · frequencyFactor(días)`;
  - `k` = 1 para la línea esperada, 0,55 y 1,35 para la franja;
  - `τ` = 10, 16 o 22 semanas;
  - tope de mejora por test.
- `generateRoutine` produce un `AiPlan` válido para `validateAiPlan`: bloques de 3 semanas + descarga, respetando material, zonas y «evitar».

**Entreno y competición** (`training/competition-tools.ts`, puro):
- `throwsByImplementWeek`, `seasonRecords` + `ageCategory` (RFEA: edad cumplida en el año);
- `attemptSchedule` (tras la 3.ª ronda se supone que pasas, a mitad de la mejora);
- `combinedWarmups`, `compareSessions`;
- `parseIcsEvents` (RFC 5545, líneas plegadas), `parseCompetitionCsv` y `newCompetitions` (sin duplicar por fecha y nombre).

**Salud:**
- `recovery/wellbeing.ts`:
  - `hoursInBed`;
  - `caffeineAtBed` (vida media 5 h);
  - `sleepTips`;
  - `moodTrend` (7 días frente a las 3 semanas previas; aviso con la línea 024);
  - `quickDashScore` (media − 1) × 25 con ≥ 10 respuestas;
  - `achillesScore` (adaptación, 0–100);
  - `mobilityFor` (umbral `lightZoneAmber`);
  - `breathingPhase`.
- `WellbeingLog.data` va cifrado. `InjuryPhoto` tiene FK a `Injury`: al borrar la molestia, `deleteInjury` borra los ficheros.
- `health/women.ts`:
  - `contraception`, `contraceptionSince` y `menopause` en los ajustes (cifrados);
  - registro `MENO` en `HealthLog`.
- `health/health-report.ts`: tipo `ANNUAL` (12 meses: entreno, molestias, recuperación, bienestar y, si procede, el cuerpo médico).

**Nutrición y estudio:**
- `nutrition/planning.ts`:
  - `shoppingFromPlan` (escala por `servings / recipe.servings` y reutiliza `shoppingFromFavorites`);
  - `planDayMacros`;
  - `sweatRate` (`(pre − post + bebido − orina) / h`; litros por hora para no pasar del 2 % del peso);
  - `supplementWeek` (`Supplement.days`, 1 = lunes; `SupplementLog` único por día).
- `study/coursework.ts`:
  - `parseCardLines` (las tarjetas a mano usan el mismo `Flashcard` y el mismo repaso);
  - `assignmentAlert`, `subjectAverages`;
  - `focusBySlot` (inicio = `createdAt − minutos`, en hora de Madrid).

**Finanzas:**
- `finance/season.ts`:
  - `seasonForecast` = máx(lineal con ≥ 30 días, gastado + competiciones pendientes × coste medio);
  - `priceAlerts`: cargos de 60 días por `subscriptionId` o por nombre normalizado (sin tildes) que superan el importe guardado.
- `SubscriptionPriceChange` se registra al editar el importe (`PATCH /api/finance/subscriptions/[id]`).
- `Receipt` (máx. 5 por movimiento, 5 MB) se borra con el movimiento.

**Plataforma:**
- `offline/outbox.ts → sendOrQueue`: agua (`POST`), hábitos (con `done` fijo: `toggleHabit(…, done)` es idempotente) y comidas.
- Con un envío en cola no se llama a `router.refresh()`: sin red recargaría la página.
- `/glance`: una consulta pequeña por bloque, sin gráficas.
- `demo/audiences.ts`: series sintéticas con PRNG de semilla (mulberry32).
- `demo/service.ts`:
  - crea el usuario con `demoAudience` y `demoExpiresAt`, en el dominio reservado `.invalid`;
  - inserta sesiones, recuperación y agua, y recalcula con `recomputeSessionsTss` (TSS, PMC y readiness);
  - crea la rutina del cuestionario;
  - como mucho 10 demo a la vez.

**Operación:**
- `prisma.ts`: pool `DB_POOL_MAX` (5) e inactividad de 30 s.
- `next.config.ts`: `outputFileTracingExcludes` y `turbopackIgnore` en las rutas de `UPLOAD_DIR`, para que el standalone no copie el proyecto.
- `docker-compose.yml`: límites de memoria y CPU, ajustes de Postgres por `command`, y `web` de solo lectura sin capacidades.
- `update.sh`:
  - build antes de migrar;
  - `dc up -d db` si cambió su configuración;
  - limpieza de huérfanos y reintento;
  - actualización del servicio de copias.

### 3.1i Integraciones: Telegram, alimentos, OCR, IA con imágenes y Strava

**Telegram por usuario** (`lib/telegram/link.ts`, `lib/admin/telegram.ts`):
- Recepción por **sondeo**: el planificador llama a `getUpdates` cada 30 s si hay `TELEGRAM_BOT_TOKEN`. No hay webhook ni puerto abierto.
- Vincular: `POST /api/account/telegram` crea un código de 8 caracteres (sin 0/O/1/I), 15 min, guardado como hash (`TelegramLinkCode`). `/start CÓDIGO` en un chat **privado** crea `TelegramLink`; un chat solo pertenece a una cuenta. `/stop` lo borra.
- Envío: `sendToUser` (`push/service.ts`) manda también a Telegram tras las mismas horas de silencio. Las etiquetas de salud (`period`, `appt-`, `weigh`, `cycle`, `health`, `injury`) salen con texto genérico. `telegramApi` exige `ok: true` y tacha el token en los logs.
- Administración: acción `reset-password-telegram` en `PATCH /api/admin/users/[id]`.

**Catálogo local y micronutrientes** (`nutrition/catalog-sync.ts`, `micros.ts`):
- `runCatalogSyncJob` (tick horario): por cada marca de `OFF_SYNC_BRANDS`, pide `/api/v2/search?brands_tags=…&countries_tags_en=spain&page_size=100&sort_by=code`, hasta 50 páginas por pasada con 6,5 s entre peticiones (< 10/min). Estado reanudable en `CatalogSyncState`; cada marca se renueva a los 7 días.
- Micronutrientes en `FoodProduct` (por 100 g) y copia en `Macros`: calcio, magnesio, sodio y potasio en mg; vitamina D y B12 en µg. OFF da g/100 g y se escala; el sodio se deriva de la sal (÷ 2,5) si falta.
- Objetivos en `prefs.microTargets` (sin umbrales personales en el código); referencias generales de la EFSA en `MICRO_INFO`.
- Alimentos propios: `FoodProduct.ownerId` (cascada). La búsqueda local los ve solo su dueño, y `createEntry` da 404 con el alimento propio de otra persona.
- **BEDCA no se incluye:** su licencia no permite reutilizar la base sin autorización expresa.

**OCR** (`files/ocr.ts`, `ocr-parse.ts`):
- `tesseract` (spa+eng) y `pdftoppm` a 200 ppp, llamados con `execFile` (sin shell), 60 s por página, máximo 20 páginas y temporales en `/tmp`.
- Sin Tesseract: 503 con `code: "ocr_unavailable"`.
- Usos:
  - `rag.ts`: los PDF sin capa de texto pasan por OCR en lugar de dar 422;
  - `POST /api/ocr/receipt`: `{amount, date, merchant}`;
  - `POST /api/ocr/label`: valores por 100 g.
- Límite `ocr`: 30 por hora. Todo es **propuesta**: el formulario se rellena y la persona guarda.

**Calendarios** (`planning/calendar-import.ts`, `study/schedule-import.ts`):
- Excel: `readXlsxRows`, que lee el XML con `fflate` y respeta `r` (no usa el paquete `xlsx`).
- PDF: `eventsFromPdfText`, por líneas «fecha + nombre + lugar».
- `.ics` de la universidad: `parseIcsSchedule` pasa `RRULE:FREQ=WEEKLY` (BYDAY, UNTIL o COUNT) a `ClassSlot` con `validFrom`/`validTo`; los eventos sueltos con «examen» pasan a `EXAM`. Convierte UTC a Europe/Madrid. `POST /api/study/classes/import` no duplica.

**IA con imágenes** (`ai/provider.ts`, `nutrition/food-ai.ts`):
- `ChatTurn.images` en los tres proveedores (Gemini `inlineData`, OpenAI `image_url` en data URL, Anthropic `image`).
- `photoToDraft`: la foto se re-codifica en el cliente (`client-image.ts`, sin EXIF) y no se guarda. Devuelve alimentos y gramos emparejados con el catálogo.
- `suggestMealPlan`: solo recetas propias (mínimo 3) y raciones a medias. `plan/accept` crea las `MealPlanEntry` de los días elegidos.

**Strava** (`lib/strava/*`):
- OAuth: `GET /api/strava/connect` redirige con `state` firmado (HMAC con `AUTH_SECRET`, 10 min) y `redirect_uri = AUTH_URL + /api/strava/callback`. Se pide el permiso `activity:read_all`.
- Tokens: cifrados con `sealJson` en `StravaLink.tokenSealed` y refrescados al caducar.
- Sincronización: horaria, `athlete/activities?after=` desde `syncedUntil` (30 días la primera vez). Detalle y streams se convierten en `ParsedActivity` y pasan por el guardado de FIT/GPX con `source = "STRAVA"` y `externalId`; `@@unique([userId, externalId])` evita duplicados. Un 429 se deja para la siguiente pasada.
- **Política** (`strava/policy.ts`, `notFromStrava`): excluye esas sesiones de
  - `data-ai.ts`;
  - el snapshot del coach (`coach.ts`; si hay Strava en la ventana, el PMC se omite);
  - las rutas de sesiones cuando quien mira no es el dueño.
- Desconectar: `deauthorize` en Strava y, si se pide, borra las sesiones importadas y recalcula la carga.
- Exportación: incluye el vínculo de Strava y de Telegram **sin tokens** y los alimentos propios.

**Ficheros reales anonimizados:** `scripts/anonymize-activity.mts` y `training/anonymize.ts` convierten un FIT, GPX o TCX en un TCX de 2020, sin GPS (o con la forma recolocada), sin dispositivo ni nombre. Van a `e2e/fixtures/real/`.

### 3.2 Recuperación

```
POST /api/recovery  (upsert por fecha)
  └─ upsertRecovery() → ensureLoadsUpToDate() → refreshReadiness(fecha)
       ├─ línea base: 60 días previos de VFC y FC de reposo
       ├─ TSB del día (DailyLoad)
       └─ computeReadiness() → readinessScore + readinessParts (desglose auditable)
```

### 3.3 Nutrición (OpenFoodFacts)

- **Búsqueda (v1.10):** `GET /api/nutrition/search?q=hacendado yogur` busca primero en el catálogo local (sincronizado y alimentos propios). Si hay 8 o más resultados, responde sin red. Si no, llama a `https://es.openfoodfacts.org/cgi/search.pl` y guarda los productos con código de barras en `FoodProduct`.
- **Código de barras:** `GET /api/nutrition/products/{ean}` consulta `/api/v2/product/{ean}`.
  - Caché local de 30 días.
  - Si OFF falla, se devuelve el dato en caché aunque esté caducado.
- **Errores de OFF:**

  | Respuesta de OFF | Resultado |
  |---|---|
  | 404 | 404 tipado |
  | 429 | Aviso de límite de peticiones |
  | Timeout de 8 s | 502 |
  | En la búsqueda, cualquier fallo | Se cae a una búsqueda en la caché local (`source: "cache"` + `warning`) |
- **User-Agent identificable:** obligatorio para OFF (`OFF_USER_AGENT`).
- **Límites de OFF:** ~10 búsquedas/min y ~100 productos/min por IP. La caché amortigua ambos.
- **Diario (`Macros`).** Cada fila guarda una **copia** de kcal y macros calculada en el momento del registro: `macro = valor_por_100g × gramos / 100`. Si OFF corrige el producto después, el histórico no cambia.
- **Objetivo del día (`NutritionGoal`, versionado).** En días con sesión se multiplica por `trainingDayKcalFactor`; el extra se asigna a hidratos (`(kcal × (factor−1)) / 4` g).

### 3.4 Finanzas: partida doble

- **Modelo:** `FinancialAccount` (`ASSET`, `LIABILITY`, `INCOME`, `EXPENSE`, `EQUITY`) + `FinancialTransaction` (cabecera) + `Posting` (líneas).
- **Signo:** `+` es débito y `−` es crédito. **Invariante: Σ `amountCents` = 0 en cada transacción.**
- **Ejemplos de asientos:**

  | Operación | Líneas |
  |---|---|
  | Gasto de 12,50 € | `Gastos +1250` / `Banco −1250` |
  | Nómina | `Banco +150000` / `Ingresos −150000` |
  | Transferencia | `Ahorro +X` / `Corriente −X` |
  | Saldo inicial | `Cuenta +X` / `Saldo inicial (EQUITY) −X` |
- **Doble garantía del invariante:**
  1. `assertBalanced()` en el servicio, que da un 400 legible.
  2. `CONSTRAINT TRIGGER posting_balanced`, `DEFERRABLE INITIALLY DEFERRED`: se comprueba en el `COMMIT`, así que ni un acceso SQL directo puede dejar un asiento descuadrado.
- **Saldo de una cuenta:** Σ de sus líneas.
- **Flujo de caja mensual:** ingresos = −Σ(INCOME) y gastos = Σ(EXPENSE), agrupados por mes con `date_trunc`.
- **Presupuestos:** gasto del periodo actual (semanal ISO, mensual, trimestral o anual) sumando la categoría y sus subcategorías.

  | Gasto respecto al presupuesto | Estado |
  |---|---|
  | `pct ≥ alertThresholdPct` | `WARNING` |
  | `pct ≥ 100` | `EXCEEDED` |
- **Suscripciones `autoPost`:** `POST /api/finance/subscriptions/run` contabiliza cada cobro vencido (≤ hoy) y avanza `nextChargeDate`.
  - Es idempotente.
  - Conserva el día ancla: un cobro el día 31 pasa a 28/29 en febrero y vuelve al 31 en marzo.

---

### 3.5 Entreno: fuerza, vídeo y atletismo (v3.7–v3.29)

- **Superseries y tipos de serie** (`training/set-types.ts`): descendente, cluster y AMRAP. La descendente suma tonelaje y carga pero no otra serie; ni ella ni el cluster estiman 1RM.
- **Discos y calentamiento** (`plates.ts`, `warmup-sets.ts`): con la barra y discos guardados en las preferencias; si el peso no sale, los dos más cercanos.
- **Barra dibujada** (`barbell.ts`, `components/training/barbell-view.tsx`): SVG sobre `platesFor`; solo `loadType` BARBELL y nunca por mano.
- **Catálogo de ejercicios** (`prisma/catalog/`, `importCatalog` en el `seed`): 849 del origen (datos © MoveKit, CC BY 4.0) con `catalogKey` estable; 20 unidos a mano a los de siempre. Se busca en el cliente (`exercise-search.ts`) con una copia por versión en la caché `atlenza-exercises`.
- **Figura 3D** (`lib/figure/`, `components/figure/`): three en diferido, un contexto WebGL por página, dibuja solo al cambiar algo (o mientras se reproduce un movimiento). Ficheros en `public/figure/`, hechos con `scripts/figure/build-figure.mts`. La IA no puede importarla (`FORBIDDEN`).
- **Series semanales por grupo** (`weekly-sets.ts`): el grupo principal suma 1 y los de apoyo 0,5; se compara con la pauta elegida.
- **Avisos y vuelta** (`rules/`, `recovery/return-step.ts`): sin ningún valor por defecto; sin regla activa no hay aviso. El escalón de vuelta solo cambia al aceptar.
- **Vídeos de lanzamientos** (`throw-video*.ts`, `ThrowVideo`): el recorte se hace en el navegador sin recodificar; cifrado en disco, máximo 60 MB por trozo y 1 GB por persona; fuera de las copias de seguridad. Medición de ángulo y velocidad con margen al 95 % (`throw-video-measure.ts`). Comparar y superponer no guardan nada.
- **Compartir un vídeo** (`throw-video-share-service.ts`, `throw-video-share-read.ts`): uno a uno, con consentimiento `COACH_VIDEO` en cada vídeo y solo con vínculo directo (no el club). Sin descarga. Se corta al dejar de compartir, al romper el vínculo o al mandar la sesión a la papelera. Los comentarios van ligados a un fotograma.
- **Talonamiento** (`run-up.ts`): carreras con marcas y viento; mediana de la salida por viento.
- **Exportar la semana** (`week-export.ts`) y **plan en JSON** (formato en [`docs/formato-plan-json.md`](docs/formato-plan-json.md)); **reglas en JSON** ([`docs/formato-reglas-json.md`](docs/formato-reglas-json.md)).

### 3.6 Recuperación y «Hoy»

- **Control de la mañana, dolor de sesión, medidas y fotos** (`recovery/morning*`, `session-pain*`, `body-measures*`): cifrados; la entrenadora solo ve lo que permite `RECOVERY` con consentimiento.
- **Hábitos asociados** (`habit-association.ts`): el hábito del día D contra sueño, VFC, pulso en reposo y readiness de D+1, hasta 180 días y con un mínimo de días con y sin. Es asociación, no causa; sin IA.
- **Hora de acostarse** (`bedtime.ts`): hora de levantarse menos objetivo, parte de la deuda, extra si mañana hay sesión exigente y minutos en dormirse.

### 3.7 Nutrición (v3.4–v3.25)

- **Alimentos y nutrientes** (`nutrition/nutrients.ts`, `reference.ts`): sin dato = `null`, nunca 0. Alimentos de laboratorio (CIQUAL, USDA) y propios.
- **Energía y macros** (`energy*.ts`, `macro-rules.ts`): basal (ISAK reciente o fórmula) × actividad + kcal de las sesiones; la calibración solo cambia al aceptar. Disponibilidad energética solo para la dueña.
- **Borradores** (voz o texto `meal-text.ts`, foto `food-ai.ts`, receta `recipe-draft.ts`, plantillas, recurrentes, menús): nada se anota sin aceptar.
- **Alérgenos** (`allergens.ts`): avisan, nunca bloquean; «sin datos» nunca significa «sin alérgenos».
- **Profesional** (`pro-view.ts`, `menu-service.ts`, `share-service.ts`, `pro-notes-service.ts`): vista de solo lectura con `NUTRITION`; compartir por copia; las notas privadas las ve solo su autora.
- **Despensa** (`pantry*.ts`): cruza por nombre y solo descuenta gramos que conoce.

### 3.8 Estudio (v3.24–v3.25)

- **Tarjetas** (`study/cards/`): frases con huecos, zonas tapadas de una imagen (cifrada) y **Anki** `.apkg` (`study/anki/`).
- **Escuchar** (`speech.ts`, voz del móvil) y **mapa mental** (`mind-map.ts`) salen del resumen, sin IA.

### 3.9 Finanzas (v3.23)

- **Metas** (`savings*.ts`): aportaciones como apuntes propios; no mueven dinero.
- **Saldo previsto** (`forecast*.ts`): suscripciones, viajes y cuotas de club pendientes **en euros**; no estima ingresos ni gasto diario.
- **Suscripciones detectadas** (`detect-subs.ts`), **patrimonio** (`net-worth.ts`) y **gastos compartidos** (`split*.ts`): los nombres de personas son texto, sin cuenta, y no generan movimientos.
- **Huso en viajes** (`travel-tz.ts`): guía de acostarse y levantarse; no es pauta médica.

### 3.10 Entrenadora sin cuenta, clubes y eventos

- **Fichas** (`managed/`): atleta sin cuenta con alias; permiso implícito sin `RECOVERY`. Planes, cuotas, seguimiento, exportación, limitación, borrado, enlace de solo lectura y «reclamar la ficha».
- **Clubes** (`clubs/`): eventos (semanales hasta 26), aforo y lista de espera, pasar lista, tablón sin respuestas, coche compartido (mayores de 18 y staff, punto de encuentro de una lista cerrada) y cuotas apuntadas.

### 3.11 Copias y operación

- **Copias** (`deploy/backup/`): cifradas con age; Administración las lista y descarga (`admin/backup-files.ts`) y las sube a **Google Drive** (`admin/backup-drive.ts`), con las claves de Google escritas en el panel.

---

## 4. Matemáticas de carga

Convención TrainingPeaks: **una hora exactamente en umbral = 100 TSS**. Todo está en `src/lib/training/` y es puro y testeado.

### 4.1 Cardio por frecuencia cardíaca: hrTSS

TRIMP de Banister, con reserva de FC `HRr = (FCmedia − FCreposo) / (FCmáx − FCreposo)`:

```
TRIMP = minutos × HRr × a × e^(b × HRr)        hombres: a=0.64, b=1.92 · mujeres: a=0.86, b=1.67
hrTSS = TRIMP(sesión) / TRIMP(60 min a LTHR) × 100
```

Necesita FCmáx, FC de reposo y LTHR, con `FCreposo < LTHR ≤ FCmáx`; si no, devuelve `null` y se prueba el siguiente método.

### 4.2 Cardio por ritmo: rTSS y swim TSS

```
IF_carrera  = ritmo_umbral / ritmo_medio        (s/km: menor = más rápido)
rTSS        = horas × IF² × 100
IF_natación = CSS / ritmo_medio_100m
sTSS_nat    = horas × IF³ × 100                 (el arrastre crece con el cubo de la velocidad)
```

### 4.3 Session-RPE (Foster)

Lineal, como está validado (Foster 2001), y reescalado a TSS:

```
carga_Foster = RPE (CR-10) × minutos
TSS_sRPE     = carga_Foster / (7 × 60) × 100       → 60 min a RPE 7 = 100
```

> Nota de diseño: un primer prototipo elevaba el RPE al cuadrado. Con datos reales sobrevaloraba las sesiones técnicas largas con mucho descanso (90 min de jabalina a RPE 8 daban 196 TSS), así que se volvió a la forma lineal validada.

### 4.4 Fuerza: series duras

No hay un sTSS estándar para fuerza. Se usa el recuento de series cercanas al fallo ponderado por esfuerzo:

```
esfuerzo  = RPE/10   (o (10 − RIR)/10; si no hay ninguno se asume RPE 7,5)
peso_serie = (esfuerzo / 0,8)²          RPE 8 → 1 · RPE 10 → 1,56 · RPE 6 → 0,56
TSS_fuerza = Σ peso_serie × 5           (~20 series duras ≈ 100 TSS; calentamiento excluido)
tonelaje   = Σ reps × (peso + factor_peso_corporal × peso_corporal)   (calentamiento excluido)
```

El tonelaje se guarda y se muestra, pero no se usa como TSS: compara mal entre ejercicios (100 kg de sentadilla no equivalen a 100 kg de curl).

**1RM estimado** (`estimateOneRm`). Las repeticiones hasta el fallo son `reps + RIR`; si no hay RIR, se usa `10 − RPE`:

| Repeticiones hasta el fallo | Fórmula |
|---|---|
| 1 | El propio peso levantado |
| 2–10 | Brzycki: `peso × 36 / (37 − r)` |
| 11–15 | Epley: `peso × (1 + r/30)` |
| > 15 | `null` (no fiable) |

En ejercicios con peso corporal (dominadas, fondos) el 1RM incluye ese peso.

### 4.5 Técnica: lanzamientos y saltos

Sin duración ni RPE: `TSS = intentos × 1,5 × (RPE/7)²`. Con duración y RPE se prefiere sRPE.

### 4.6 Selección automática del método

`computeSessionTss()` devuelve el método elegido y **todos los candidatos** (`tssCandidates`), para auditarlo:

```
MANUAL  >  HR_TSS  >  PACE_TSS  >  SRPE  >  TONNAGE (series duras) / TECHNICAL
```

### 4.7 PMC: CTL, ATL, TSB y ACWR

Modelo impulso-respuesta de Banister (`pmc.ts`), con recurrencia diaria. **Los días sin entreno cuentan como TSS 0**; si no, la fatiga nunca bajaría.

```
CTL_hoy = CTL_ayer + (TSS_hoy − CTL_ayer) / 42        Fitness
ATL_hoy = ATL_ayer + (TSS_hoy − ATL_ayer) / 7         Fatiga
TSB_hoy = CTL_ayer − ATL_ayer                          Forma con la que se llega a hoy
ACWR    = ATL / CTL                                    solo con ≥ 28 días de historia
rampa   = CTL_hoy − CTL_hace_7_días
```

- **Constantes 42 y 7:** configurables por atleta (`AthleteProfile`). Al cambiarlas se recalcula toda la serie.
- **`DailyLoad`:** tabla materializada que se puede recalcular en cualquier momento. `recomputeDailyLoads(desde)` usa como semilla el día anterior, reescribe desde esa fecha y refresca el readiness del rango.
- **Lectura actualizada:** `ensureLoadsUpToDate()` alarga la serie hasta hoy antes de cada lectura.
- **Umbral del ACWR:** antes de 28 días el CTL es casi 0 y el cociente se dispara (con datos reales llegó a 5,54 a los 3 días). Por eso es `null` hasta entonces.

### 4.8 Readiness (0–100)

Combina la forma (TSB) con marcadores de recuperación (`readiness.ts`):

| Componente | Peso | Cálculo de la puntuación (0–100) |
|---|---|---|
| VFC | 30 % | z = (ln rMSSD_hoy − media(ln base)) / max(sd, 0,05) → `75 + 30·z` (Plews: escala logarítmica y comparación individual) |
| TSB | 20 % | `70 + 2·TSB` (0 → 70; −30 → 10; +15 → 100) |
| Sueño | 20 % | horas: `100 − 20·déficit_vs_8h − 5·exceso_sobre_10h` (70 %) + calidad 1–5 (30 %) |
| FC en reposo | 10 % | z frente a línea base con sd mínima 1,5 → `75 − 30·z` |
| DOMS | 10 % | `100 − 10·DOMS` |
| Bienestar | 10 % | media de fatiga, estrés y ánimo (1–5; fatiga y estrés invertidos) |

Reglas:

- **Línea base:** los 60 días anteriores, con un mínimo de 5 mediciones. Sin línea base no hay componente de VFC ni de FC.
- **Componentes que faltan:** los pesos se **renormalizan**. Si hay menos del 30 % del peso total, el resultado es `null`.
- **Interpretación:**

  | Puntuación | Estado |
  |---|---|
  | ≥ 75 | `READY` |
  | 50–74 | `MODERATE` |
  | < 50 | `RECOVER` |
- **`readinessParts`:** guarda el desglose y el peso usado para poder explicar el número.

---

## 5. Atlenza IA (la IA de cada usuario)

**Proveedores (v1.9).** Cada persona elige su IA en *Ajustes → IA* (`PUT /api/account/ai-provider`, `src/lib/ai/credentials.ts`). La capa común está en `src/lib/ai/provider.ts` y la usan `generateJson`, `generateText` y `embedTexts` (`src/lib/ai/llm.ts`), siempre con la IA del **dueño de los datos**:

| Proveedor | Cómo se llama | Embeddings para apuntes |
|---|---|---|
| `GEMINI` | SDK `@google/genai` (JSON con `responseJsonSchema`) | `gemini-embedding-001` a 768 |
| `OPENAI` | `POST {baseUrl}/chat/completions` y `/embeddings` (`dimensions: 768`): OpenAI, Mistral, Groq, DeepSeek, OpenRouter, Together o un modelo local (Ollama, LM Studio, vLLM) | El que elija, si da 768 dimensiones (p. ej. `text-embedding-3-small`, `nomic-embed-text`) |
| `ANTHROPIC` | `POST https://api.anthropic.com/v1/messages` | No tiene: los apuntes se buscan por texto |

- **Clave:** `AiCredential.keySealed` (AES-256-GCM con `DATA_ENCRYPTION_KEY`, entra en la rotación de claves). Solo se ven sus 4 últimos caracteres (`keyHint`); no va en la exportación ni en respuestas, y los errores del proveedor la tachan.
- **Al guardar** se hace una prueba real (un «OK» y, si hay modelo de embeddings, un vector de 768); si falla, no se guarda nada. Cambiar de proveedor o de URL retira `aiConsentAt` y reindexa en segundo plano los apuntes vectorizados con otro modelo (`documentsToReindex`).
- **URL (SSRF):** valen las predefinidas y las de `AI_LOCAL_BASE_URLS` (las autoriza la administración, p. ej. `http://ollama:11434/v1`). Cualquier otra debe ser https y resolver a IP pública; se comprueba antes de cada llamada y sin seguir redirecciones.
- **Respaldo:** si alguien no tiene IA propia y el servidor define `GEMINI_API_KEY`, se usa esa. Sin ninguna, 503 `ai_not_configured`.
- **Cuentas demo:** no pueden configurar una IA propia.

**IA local primero.** Con `LOCAL_AI_BASE_URL` el servidor de IA propio va primero (`src/lib/ai/local.ts`). Con `LOCAL_AI_ONLY=true` nada sale a proveedores externos; con el local apagado la IA responde 503. La recuperación sin permiso `RECOVERY` se quita del prompt y del texto (`ai/recovery-redact.ts`).

**Consentimiento.** Nada sale hacia la IA sin permiso explícito del dueño de los datos: `User.aiConsentAt` (interruptor en *Ajustes → Privacidad e IA*, `PUT /api/account/ai-consent`). `assertAiAllowed(userId)` (`src/lib/ai/guard.ts`) se ejecuta al principio de la subida y del proceso de apuntes, `askStudyQuestion`, `generateFlashcards` y `generateWeeklyCoachReport`. En el coach cuenta el consentimiento del **atleta**, aunque el informe lo pida su entrenador.

**Tareas programadas** (`src/instrumentation.ts` → `src/lib/scheduler.ts`, `SCHEDULER_ENABLED`): al arrancar y cada hora, cobra las suscripciones vencidas de todos los usuarios, envía el resumen diario por push (desde las 7:00), genera el informe del coach de la semana anterior a quien tenga consentimiento, haya entrenado y aún no lo tenga, y aplica los plazos de conservación (`RETENTION_*_DAYS`). Las tareas son idempotentes: si el contenedor estuvo apagado, se ponen al día al arrancar. El cobro de suscripciones reserva la fecha con un `UPDATE … WHERE nextChargeDate = <leída>` para no cobrar dos veces si coincide con el botón manual.

### 5.1 RAG sobre apuntes

```
POST /api/ai/documents (multipart: file, subject?)            → 202 + documento en PENDING
  ├─ assertAiAllowed(): sin IA (propia ni del servidor) → 503; sin consentimiento → 403 (antes de tocar disco)
  ├─ valida: PDF / TXT / MD / DOCX / PPTX, ≤ 15 MB, contenido real (PDF empieza por %PDF-, texto = UTF-8 sin NUL)
  │          y cuota por usuario (UPLOAD_QUOTA_MB, 5120 MB por defecto y como tope)
  ├─ guarda el fichero en UPLOAD_DIR/<userId>/<docId>.<ext>
  └─ encola el trabajo (pg-boss, cola "ingest-document")

trabajador (src/lib/jobs/queue.ts, arrancado en instrumentation.ts) → processDocument()
  ├─ vuelve a comprobar el consentimiento (pudo retirarse entre subida y proceso)
  ├─ extrae texto: unpdf (pdf.js), por página
  ├─ trocea: chunkText() ≈1200 caracteres, 200 de solape,
  │          corte en párrafo > frase > palabra; conserva la página de origen
  ├─ embeddings con la IA del usuario (768, lotes de 100, normalización L2);
  │  sin embeddings → solo fragmentos, embedModel = "texto"
  └─ borra fragmentos previos + INSERT DocumentChunk + UPDATE embedding = '[…]'::vector (idempotente)
```

- **Cola:** pg-boss guarda los trabajos en el esquema `pgboss` del mismo PostgreSQL (sin Redis). Un trabajo a la vez; 2 reintentos con espera creciente; caduca a los 15 min. Si falla, el documento queda en `FAILED` con el motivo y se puede reintentar (`POST /api/ai/documents/[id]/retry`). La UI refresca la lista cada 3 s mientras haya documentos en curso.

- **Consulta:**
  1. `embed(pregunta, RETRIEVAL_QUERY)` con la IA del usuario.
  2. Documentos vectorizados con **ese mismo modelo** (`StudyDocument.embedModel`): KNN por **distancia coseno** sobre el índice **HNSW** (`vector_cosine_ops`, m=16, ef_construction=64), siempre **filtrado por `userId`**.
  3. El resto (IA sin embeddings o documentos pendientes de reindexar): texto completo en español (`to_tsvector('spanish')` + `websearch_to_tsquery`), con la puntuación escalada para compararla.
  4. Se queda con los 6 mejores y descarta los de similitud < 0,35.
- **Respuesta:** prompt de sistema "responde solo con los fragmentos, cita con [n]; si no está, dilo". Se envían los últimos 10 mensajes del hilo como contexto.
- **Persistencia:** `ChatMessage` con `citations` (fragmento, documento, página, score) y el consumo de tokens.
- **Por qué `vector(768)`:** cabe en HNSW (límite de 2000 dimensiones) y ocupa 4 veces menos que 3072. **Cambiar el modelo o la dimensión obliga a re-vectorizar** todos los documentos (`embedModel` queda registrado en cada documento).
- **Prisma y pgvector:**
  - Prisma no soporta el tipo `vector`: la columna es `Unsupported("vector(768)")` y se lee y escribe con `$queryRaw` / `$executeRaw`.
  - Prisma tampoco sabe declarar índices HNSW. Por eso `DocumentChunk` está marcada como **tabla externa** en `prisma.config.ts` (`experimental.externalTables`); sin eso, cada `migrate dev` generaría un `DROP INDEX`.
  - **Consecuencia:** los cambios de estructura de `DocumentChunk` se escriben a mano en SQL dentro de una migración.

### 5.2 Flashcards

- **Generación:** toma fragmentos repartidos por todo el documento (máximo ~40 000 caracteres) y llama a `generateJson()` con un esquema zod.
  - Gemini recibe el esquema como `responseJsonSchema` (decodificación restringida); el resto de proveedores, en las instrucciones.
  - El servidor vuelve a **validar** la respuesta: si no cumple el contrato, 502.
- **Repaso: FSRS-6** (`src/lib/study/cards/fsrs.ts`, sin dependencia, con los parámetros publicados).
  - Cada tarjeta guarda estabilidad (días hasta que el recuerdo baja al 90 %) y dificultad (1–10).
  - Notas 0–5 (herencia de SM-2): 0–2 «otra vez», 3 «difícil», 4 «bien», 5 «fácil».
  - Retención elegible de 80 a 95 % (90 % por defecto).
  - Las tarjetas que venían de SM-2 conservan su fecha y se convierten al repasarlas (`fromSm2`). «Otra vez» vuelve mañana.
  - Cada repaso queda en `FlashcardReviewLog` (desde v3.24).
- `src/lib/ai/sm2.ts` ya no se usa (queda con sus tests).

### 5.3 Coach de rendimiento semanal

- **Endpoints:**
  - `POST /api/ai/coach/weekly` (por defecto, la semana ISO anterior) hace un upsert de `CoachReport(userId, weekStart)`.
  - `GET …?preview=1` devuelve el snapshot sin llamar a la IA.
- **Snapshot** (`buildWeeklySnapshot`). Es **lo único que ve el modelo**:
  - Carga total y por tipo (pista, técnica, fuerza): sesiones, TSS y minutos; además, el TSS de la semana anterior.
  - PMC: CTL al inicio y al final, ATL, TSB, ACWR y rampa.
  - Por sesión: lanzamientos (intentos, nulos, mejor marca, valoración media) y fuerza (tonelaje, series efectivas, series duras equivalentes).
  - Recuperación diaria y media semanal frente a la **línea base de 28 días** (VFC, sueño, FC de reposo, DOMS, readiness).
  - Ciclos activos y competiciones de los próximos 35 días.
- **Prompt de sistema** (`COACH_SYSTEM_PROMPT` en `src/lib/ai/coach.ts`). Incluye estos criterios, que el modelo debe aplicar con juicio:
  - Rampa de CTL > 5–8 puntos/semana o ACWR > 1,3–1,5 indican riesgo de sobrecarga.
  - TSB sostenido por debajo de −20 a −30 indica fatiga acumulada.
  - VFC por debajo de su línea base junto con FC de reposo por encima indica que conviene bajar la intensidad.
  - Sueño < 7 h: recomendar sueño antes que cambiar la carga.
  - Lanzadores y saltadores con fatiga: recortar primero los intentos de máxima intensidad o el peso del implemento (codo, hombro, lumbar, tendones).
  - Fuerza con readiness bajo: mantener la intensidad y recortar volumen.
  - Competición en ≤ 14 días: tapering (−40 a −60 % de volumen, intensidad mantenida).
  - Cada recomendación debe citar el dato que la justifica. Si faltan datos, va a `dataGaps`. Nunca diagnosticar lesiones.
- **Salida validada:** `riskLevel`, `summary`, `keyFindings[]`, `recommendations[{area, action, rationale, priority}]`, `nextWeek{targetTssMin, targetTssMax, maxHardSessions, notes}` y `dataGaps[]`.
- **Automático:** el planificador genera cada semana el informe de la anterior a quien tiene consentimiento, ha entrenado y aún no lo tiene (`src/lib/scheduler.ts`).

---

### 5.4 Crear planificación con IA (v1.4)

```
POST /api/ai-plan  {cuestionario}                              src/app/api/ai-plan/route.ts
  └─ generateAiPlan()                                          src/lib/ai-plan/service.ts
       ├─ PAR-Q: cualquier respuesta de seguridad marcada → 422 (no se genera)
       ├─ buildPlanPrompt()   solo el cuestionario: sin fechas, sin nombre, sin ciclo     prompt.ts
       ├─ generateJson(aiPlanSchema)  semanas tipo por fase (+ versión suave por sesión)   schema.ts
       ├─ validateAiPlan()    material del sitio, zonas excluidas, minutos +15 %, progresión ≤ 10 %,
       │                      calentamiento, descarga cada ≤ 4 semanas; si falla, 1 reintento con los errores
       └─ expandAiPlan()      fases → días con fecha (PlanMeso source=AI, status=DRAFT + PlanDay)  expand.ts
POST /api/ai-plan/[code]/activate    → MESO en el calendario + materialize() (sesiones PLANNED)
POST /api/ai-plan/[code]/feedback    → ajusta la semana siguiente con reglas locales (adjust.ts), sin IA
PATCH /api/planning/plan/day/[id]    → versión suave · cambiar de sitio (alternativas; si no, petición pequeña) · alternativa
```

- **Ciclo menstrual** (`CycleProfile`, `CycleLog`): JSON cifrado con AES-256-GCM (`sealJson`/`openJson`, clave `DATA_ENCRYPTION_KEY` o, si no está, `TOTP_ENCRYPTION_KEY`). La fase se calcula en local (`src/lib/health/cycle.ts`); con anticonceptivo hormonal no se estiman fases. La IA nunca recibe estos datos: genera una «versión suave» genérica de cada sesión y la app la propone según los síntomas. El coach no tiene ruta para leerlos.
- **Sin IA configurada** la sección lo explica; en la CI y los E2E, `LIFEOS_FAKE_AI=1` sustituye a la IA por un generador determinista (`fake.ts`). **No usar en producción.**

## 6. Referencia de la API

406 rutas en `src/app/api`. **Sesión** = la cuenta que ha entrado, sobre sus datos (además, `requireUser` del § 2). **Coach: ÁMBITO** = la entrenadora puede con `?athleteId=` si tiene ese ámbito (`write` = además `canPlan`). **Pública** = sin sesión; el secreto es un token. Los cuerpos son JSON validados con zod y las fechas van en `AAAA-MM-DD`; detalle exacto en cada `route.ts`.

### Cuenta, acceso y ajustes (34)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/account` | DELETE | Sesión | Borra la cuenta y sus datos (contraseña y la palabra «ELIMINAR») |
| `/api/account/2fa` | GET, POST, PUT, DELETE | Sesión | Estado, activar, confirmar y desactivar la verificación en dos pasos |
| `/api/account/2fa/recovery-codes` | POST | Sesión | Genera 10 códigos de recuperación nuevos (pide contraseña) |
| `/api/account/activity` | GET | Sesión | Últimos eventos de seguridad de la cuenta |
| `/api/account/ai-consent` | GET, PUT | Sesión | Ver y cambiar el consentimiento para la IA |
| `/api/account/ai-provider` | GET, PUT, DELETE | Sesión | Ver, guardar y borrar la IA propia (la clave nunca se devuelve) |
| `/api/account/ai-provider/test` | POST | Sesión | Probar la conexión con la IA guardada |
| `/api/account/email` | POST | Sesión | Cambiar el correo (contraseña y, con 2FA, código o llave) |
| `/api/account/export` | GET | Sesión | Descargar mis datos en JSON, entero o por módulos |
| `/api/account/health-consent` | GET, POST, DELETE | Sesión | Estado, dar y retirar el consentimiento de salud |
| `/api/account/onboarded` | POST | Sesión | Marcar el primer uso como hecho o descartado |
| `/api/account/passkeys` | GET, POST | Sesión | Listar llaves de acceso y registrar una nueva |
| `/api/account/passkeys/[id]` | DELETE | Sesión | Borrar una llave de acceso |
| `/api/account/password` | POST | Sesión | Cambiar la contraseña (cierra todas las sesiones) |
| `/api/account/privacy` | GET, POST | Sesión | Consentimientos, derechos RGPD y limitación del tratamiento |
| `/api/account/reauth-options` | POST | Sesión | Reto de llave de acceso para confirmar operaciones sensibles |
| `/api/account/restore` | GET, POST | Sesión | Saber si la cuenta está vacía y restaurar un JSON exportado |
| `/api/account/sessions` | DELETE | Sesión | Cerrar sesión en todos los dispositivos |
| `/api/account/telegram` | GET, POST, PATCH, DELETE | Sesión | Vincular, pausar y desvincular Telegram |
| `/api/account/terms` | POST | Sesión | Aceptar la versión vigente de condiciones y privacidad |
| `/api/auth/[...nextauth]` | GET, POST | Pública (Auth.js) | Inicio y cierre de sesión, sesión y CSRF |
| `/api/auth/register` | POST | Pública (límite por IP) | Crear cuenta de atleta; respeta `ALLOW_REGISTRATION` |
| `/api/csp-report` | POST | Pública (límite por IP) | Informes de violación de la CSP |
| `/api/health` | GET | Pública (detalle con sesión) | Salud del servicio (Docker, `update.sh`, vigilante) |
| `/api/passkeys/login-options` | POST | Pública (límite por IP) | Reto para entrar con una llave de acceso |
| `/api/profile` | GET, PATCH | Sesión | Perfil del atleta |
| `/api/settings/apple-fitness/test` | POST | Sesión | Probar el envío con el token |
| `/api/settings/apple-fitness/token` | GET, POST, DELETE | Sesión | Estado, generar y revocar el token de Apple |
| `/api/settings/prefs` | GET, PATCH | Sesión | «Mis reglas»: umbrales y ajustes |
| `/api/settings/rules` | GET, POST | Sesión | Reglas propias de aviso |
| `/api/settings/rules/[key]` | PATCH, DELETE | Sesión | Editar, activar o borrar una regla |
| `/api/settings/rules/export` | GET | Sesión | Exportar las reglas a JSON |
| `/api/settings/rules/import` | POST | Sesión | Importar reglas (vista previa y aceptar) |
| `/api/usage` | GET, POST | Sesión | Uso local de la app (solo en esta instalación) |

### Administración (17)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/admin/backups` | GET | ADMIN con 2FA | Listar las copias cifradas del servidor |
| `/api/admin/backups/[file]` | GET | ADMIN con 2FA | Descargar una copia (cifrada con age) |
| `/api/admin/backups/drive` | GET, POST, PUT, DELETE | ADMIN con 2FA | Estado, credenciales, subida manual y desconexión de Google Drive |
| `/api/admin/backups/drive/callback` | GET | ADMIN con 2FA | Vuelta de Google: guarda la conexión y empieza la subida |
| `/api/admin/backups/drive/connect` | GET | ADMIN con 2FA | Empezar la conexión OAuth con Google Drive |
| `/api/admin/catalog-sync` | GET, POST | ADMIN con 2FA | Estado y pasada corta de la sincronización del catálogo de alimentos |
| `/api/admin/demo` | GET, POST | ADMIN con 2FA | Listar y crear cuentas demo |
| `/api/admin/demo/[id]` | DELETE | ADMIN con 2FA | Borrar una cuenta demo |
| `/api/admin/integrity` | POST | ADMIN con 2FA | Revisión de integridad (solo lectura) |
| `/api/admin/invitations` | GET, POST | ADMIN con 2FA | Listar y crear invitaciones |
| `/api/admin/invitations/[id]` | DELETE | ADMIN con 2FA | Revocar una invitación |
| `/api/admin/reference-foods` | GET, POST | ADMIN con 2FA | Estado de los alimentos de laboratorio y borradores de nombres en español |
| `/api/admin/reference-foods/[id]` | PATCH | ADMIN con 2FA | Aceptar, corregir o descartar el nombre en español |
| `/api/admin/rotate-keys` | POST | ADMIN con 2FA | Volver a cifrar todo con la clave actual |
| `/api/admin/status` | GET | ADMIN con 2FA | Estado del servidor |
| `/api/admin/users` | GET | ADMIN con 2FA | Cuentas de la instalación (solo datos de acceso) |
| `/api/admin/users/[id]` | POST | ADMIN con 2FA | Suspender, reactivar o crear un enlace de contraseña nueva |

### Entrenamiento (55)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/training/aliases` | POST | Sesión | Enlazar un ejercicio del plan con el catálogo o la RM |
| `/api/training/apple-fitness` | POST | Pública con token personal | Entrenos del Atajo de iOS → bandeja |
| `/api/training/apple-fitness/import` | POST | Sesión | Entrenos del `export.xml` leídos en el navegador |
| `/api/training/apple-fitness/pending` | GET | Sesión | Bandeja de borradores del reloj |
| `/api/training/apple-fitness/pending/[id]` | POST | Sesión | Completar, crear o descartar un borrador |
| `/api/training/equipment` | GET, POST | Sesión | Material y desgaste |
| `/api/training/equipment/[id]` | PATCH, DELETE | Sesión | Anotar usos, retirar o borrar |
| `/api/training/exercises` | GET, POST | Sesión · coach: SESSIONS (lectura) | Catálogo de ejercicios |
| `/api/training/exercises/catalog` | GET | Sesión | Catálogo global para el buscador (nada de la cuenta; caché por versión) |
| `/api/training/exercises/[id]` | GET, PATCH, DELETE | Sesión · coach: SESSIONS (lectura) | Ver, editar (grupo muscular, tipo de carga) o borrar |
| `/api/training/exercises/[id]/video` | GET, PUT, DELETE | Sesión · coach: SESSIONS (lectura) | Vídeo de un ejercicio |
| `/api/training/history-import` | POST | Sesión | Importar historial: vista previa y guardar |
| `/api/training/history-import/template` | GET | Sesión | Plantilla CSV o XLSX |
| `/api/training/import` | POST | Sesión | Importar un archivo `.fit`, `.gpx` o `.tcx` |
| `/api/training/minimums` | GET, POST | Sesión | Mínimas y objetivos |
| `/api/training/minimums/[id]` | DELETE | Sesión | Borrar una mínima |
| `/api/training/pmc` | GET | Sesión · coach: LOAD | Serie PMC y recuperación |
| `/api/training/prehab` | GET, POST | Sesión | Rutinas de prehabilitación |
| `/api/training/prehab/[id]` | PATCH | Sesión | Editar o archivar |
| `/api/training/prehab/[id]/toggle` | POST | Sesión | Marcar el día |
| `/api/training/recompute` | POST | Sesión · coach: LOAD (write) | Recalcular TSS y PMC |
| `/api/training/records` | GET | Sesión · coach: LOAD | Marcas personales |
| `/api/training/reference-curves` | GET, POST | Sesión (crear: entrenadora o ADMIN) | Curvas de referencia citadas |
| `/api/training/reference-curves/[id]` | DELETE | Sesión (autora) | Borrar una curva |
| `/api/training/reference-curves/[id]/compare` | GET | Sesión · coach: LOAD | Comparar tus resultados con la curva |
| `/api/training/rm` | GET, POST | Sesión | Tabla de RM |
| `/api/training/rm/[id]` | DELETE | Sesión | Borrar un valor |
| `/api/training/rm/import` | GET, POST | Sesión | Importar la RM del anexo del plan |
| `/api/training/rm/test` | POST | Sesión | Serie de test → RM estimada |
| `/api/training/run-ups` | POST | Sesión | Crear un talonamiento |
| `/api/training/run-ups/[id]` | PATCH, DELETE | Sesión | Editar o borrar un talonamiento |
| `/api/training/run-ups/[id]/checks` | POST | Sesión | Anotar que se usó |
| `/api/training/run-ups/[id]/checks/[checkId]` | DELETE | Sesión | Borrar ese apunte |
| `/api/training/sessions` | GET, POST | Sesión · coach: SESSIONS (crear: write) | Listar y crear sesiones |
| `/api/training/sessions/[id]` | GET, PATCH, DELETE | Sesión · coach: SESSIONS | Ver, editar o enviar a la papelera |
| `/api/training/sessions/[id]/close` | POST | Sesión | Cierre rápido de la sesión |
| `/api/training/sessions/[id]/comments` | GET, POST, DELETE | Sesión · coach: SESSIONS | Comentarios atleta–entrenadora |
| `/api/training/sessions/[id]/move` | POST | Sesión | Mover o duplicar una sesión planificada |
| `/api/training/sessions/[id]/pain` | GET, POST | Sesión | Dolor por zona (salud) |
| `/api/training/sessions/[id]/reschedule` | GET | Sesión | Huecos sugeridos para recolocar |
| `/api/training/templates` | GET, POST | Sesión | Plantillas de sesión |
| `/api/training/templates/[id]` | PATCH, DELETE | Sesión (compartir: COACH) | Borrar o compartir una plantilla |
| `/api/training/templates/[id]/copy` | POST | Sesión | Copiar una plantilla compartida |
| `/api/training/tests` | GET, POST | Sesión | Tests físicos |
| `/api/training/tests/[id]` | DELETE | Sesión | Borrar un test |
| `/api/training/tests/fv` | GET, POST | Sesión | Perfil fuerza-velocidad |
| `/api/training/tests/fv/[id]` | DELETE | Sesión | Borrar una serie F-V |
| `/api/training/tests/jump` | POST | Sesión | Saltos medidos en vídeo |
| `/api/training/thresholds` | GET, POST | Sesión · coach: LOAD (guardar: write) | Umbrales por fecha de vigencia |
| `/api/training/throw-videos` | GET, POST | Sesión | Vídeos de lanzamientos (solo la dueña) |
| `/api/training/throw-videos/[id]` | GET, PATCH, DELETE | Sesión | Ver, asignar, medir o borrar un vídeo |
| `/api/training/throw-videos/[id]/comments/[commentId]` | DELETE | dueña del vídeo | Quitar un comentario |
| `/api/training/throw-videos/[id]/shares` | POST, DELETE | dueña del vídeo | Compartir o dejar de compartir con una entrenadora |
| `/api/training/throw-videos/shares` | GET, DELETE | dueña del vídeo | Contar y dejar de compartir todos |
| `/api/training/week/export` | GET | Sesión | Exportar una semana en Markdown o JSON |

### Planificación y plan con IA (34)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/ai-plan` | POST | Sesión | Cuestionario → plan con IA en borrador |
| `/api/ai-plan/[code]/activate` | POST | Sesión · coach: PLANNING (write) | Activar el borrador (crea las sesiones planificadas) |
| `/api/ai-plan/[code]/feedback` | POST | Sesión | Valorar la semana y proponer cambios (no toca el plan) |
| `/api/ai-plan/[code]/feedback/apply` | POST | Sesión | Aplicar al plan los cambios propuestos |
| `/api/ai-plan/[code]/regenerate` | POST | Sesión | Generar otro borrador con las mismas respuestas |
| `/api/goals` | GET, POST | Sesión | Objetivos con su progreso |
| `/api/goals/[id]` | PATCH, DELETE | Sesión | Actualizar o borrar un objetivo |
| `/api/habits` | GET, POST | Sesión | Hábitos y rachas |
| `/api/habits/[id]` | PATCH, DELETE | Sesión | Renombrar, archivar o borrar un hábito |
| `/api/habits/[id]/toggle` | POST | Sesión | Marcar o desmarcar un día |
| `/api/planning/competitions/import` | POST | Sesión | Añadir competiciones de un calendario |
| `/api/planning/competitions/parse` | POST | Sesión | Leer el calendario de la federación o del club |
| `/api/planning/cycles` | GET, POST | Sesión · coach: PLANNING | Ciclos de la temporada |
| `/api/planning/cycles/[id]` | DELETE | Sesión · coach: PLANNING (write) | Borrar un ciclo y sus subciclos |
| `/api/planning/events` | GET, POST | Sesión · coach: PLANNING | Eventos del calendario |
| `/api/planning/events/[id]` | PATCH, DELETE | Sesión · coach: PLANNING (write) | Cambiar el lugar o borrar un evento |
| `/api/planning/import` | POST | Sesión · coach: PLANNING (write) | Importar el plan (PDF, zip o Word) |
| `/api/planning/manual` | GET, POST | Sesión · coach: PLANNING (write) | Crear un plan propio |
| `/api/planning/manual/[code]/duplicate` | POST | Sesión · coach: PLANNING (write) | Copiar una semana en la siguiente |
| `/api/planning/manual/[code]/week-template` | POST, PUT | Sesión · coach: PLANNING (write) | Guardar o aplicar una semana tipo |
| `/api/planning/manual/day/[id]` | PUT | Sesión · coach: PLANNING (write) | Guardar un día del plan propio |
| `/api/planning/manual/day/[id]/all-weeks` | POST | Sesión · coach: PLANNING (write) | Llevar cambios a todas las semanas (con vista previa) |
| `/api/planning/plan` | GET | Sesión | Bloques importados con sus versiones |
| `/api/planning/plan/[code]` | DELETE | Sesión · coach: PLANNING (write) | Borrar un bloque importado |
| `/api/planning/plan/day/[id]` | POST | Sesión | Versión suave, otro sitio o ejercicio alternativo |
| `/api/planning/plan/variant` | POST | Sesión · coach: PLANNING (write) | Activar otra versión de un bloque |
| `/api/planning/taper` | GET, POST | Sesión · coach: PLANNING (write) | Proponer, aplicar o quitar el afinamiento |
| `/api/review` | GET, PUT | Sesión | Revisión semanal |
| `/api/routine` | GET, POST | Sesión | Rutinas del cuestionario (borrador, sin IA) |
| `/api/routine/[id]/tests` | POST | Sesión | Anotar un retest |
| `/api/tasks` | GET, POST | Sesión | Tareas (también repetidas) |
| `/api/tasks/[id]` | PATCH, DELETE | Sesión | Editar o borrar una tarea |
| `/api/trash` | GET | Sesión | Papelera (7 días) |
| `/api/trash/[id]/restore` | POST | Sesión | Deshacer un borrado |

### Recuperación, salud y seguridad (49)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/health/biomarkers` | GET, POST | Sesión | Biomarcadores propios (cifrados) |
| `/api/health/biomarkers/[id]` | PATCH, DELETE | Sesión | Editar o borrar un biomarcador |
| `/api/health/biomarkers/[id]/entries` | PUT, DELETE | Sesión | Guardar o borrar un valor |
| `/api/health/body-composition` | GET, POST, DELETE | Sesión | Composición corporal ISAK (solo la dueña) |
| `/api/health/body-composition/import` | POST | Sesión | Importar mediciones ISAK (CSV o JSON) |
| `/api/health/body-composition/preview` | POST | Sesión | Calcular sin guardar |
| `/api/health/cycle` | GET, PUT, DELETE | Sesión | Ajustes del ciclo (cifrados) y borrado |
| `/api/health/cycle/log` | POST | Sesión | Registro diario del ciclo |
| `/api/health/reports` | GET, POST | Sesión | Enlaces temporales para médica, fisio o informe anual |
| `/api/health/reports/[id]` | DELETE | Sesión | Revocar un enlace |
| `/api/health/women` | GET, PUT, DELETE | Sesión | Salud de la mujer (cifrada) |
| `/api/health/women/log` | POST, DELETE | Sesión | Cribado, analítica, suelo pélvico y descansos |
| `/api/recovery` | GET, POST | Sesión · coach: RECOVERY | Registro diario de recuperación (calcula readiness) |
| `/api/recovery/apple-health` | POST | Pública con token personal (salud exige consentimiento) | Métricas diarias del Atajo de iOS |
| `/api/recovery/apple-health/conflicts/[id]` | POST | Sesión | Elegir el valor en un conflicto |
| `/api/recovery/appointments` | GET, POST | Sesión | Citas médicas o de fisio |
| `/api/recovery/appointments/[id]` | DELETE | Sesión | Borrar una cita |
| `/api/recovery/body` | GET, POST | Sesión | Perímetros y pliegues (cifrados) |
| `/api/recovery/body/[id]` | DELETE | Sesión | Borrar una medida |
| `/api/recovery/import` | POST | Sesión | Importar VFC y sueño en CSV |
| `/api/recovery/import/days` | POST | Sesión | Totales diarios de Apple Salud leídos en el navegador |
| `/api/recovery/import/glucose` | POST | Sesión | Muestras de glucosa del `export.xml` |
| `/api/recovery/injuries` | GET, POST | Sesión · coach: RECOVERY (lectura) | Lesiones y molestias |
| `/api/recovery/injuries/[id]` | PATCH, DELETE | Sesión | Editar o borrar una lesión |
| `/api/recovery/injuries/[id]/photos` | POST | Sesión | Subir una foto de la molestia |
| `/api/recovery/injuries/[id]/protocol` | GET, POST, PUT, DELETE | Sesión · coach: RECOVERY (lectura) | Vuelta por fases |
| `/api/recovery/injuries/[id]/protocol/step` | POST | Sesión | Aceptar subir o bajar de escalón |
| `/api/recovery/morning` | GET, POST, DELETE | Sesión · coach: RECOVERY (lectura) | Control de la mañana |
| `/api/recovery/morning/symptoms` | GET, POST | Sesión | Síntomas propios del control |
| `/api/recovery/morning/symptoms/[id]` | PATCH, DELETE | Sesión | Editar o borrar un síntoma |
| `/api/recovery/morning/zones` | GET, POST | Sesión | Zonas propias del control |
| `/api/recovery/morning/zones/[id]` | PATCH, DELETE | Sesión | Editar o borrar una zona |
| `/api/recovery/photos/[id]` | GET, DELETE | Sesión | Ver o borrar una foto de molestia |
| `/api/recovery/physio` | GET, POST | entrenadora (crear) · atleta (ver) | Protocolos de fisio |
| `/api/recovery/physio/[id]` | GET, PATCH, DELETE | entrenadora autora | Ver, editar o borrar un protocolo |
| `/api/recovery/physio/[id]/shares` | POST, DELETE | entrenadora autora | Compartir o dejar de compartir |
| `/api/recovery/physio/shared/[shareId]` | GET, PATCH | atleta destinataria | Seguir el protocolo compartido |
| `/api/recovery/progress-photos` | GET, POST | Sesión | Fotos de progreso (solo la dueña) |
| `/api/recovery/progress-photos/[id]` | GET, DELETE | Sesión | Ver o borrar una foto |
| `/api/recovery/supplements` | GET, POST | Sesión | Suplementos (sin dosis) |
| `/api/recovery/supplements/[id]` | PATCH, DELETE | Sesión | Editar o terminar un suplemento |
| `/api/recovery/supplements/[id]/log` | POST | Sesión | Marcar la toma de un día |
| `/api/recovery/trends` | GET | Sesión | Tendencias de meses |
| `/api/recovery/wellbeing` | GET, POST | Sesión | Diario de bienestar |
| `/api/recovery/wellbeing/[id]` | DELETE | Sesión | Borrar una entrada |
| `/api/safety` | GET | Sesión | «Entreno sola»: estado |
| `/api/safety/contacts` | POST | Sesión | Invitar a un contacto de confianza |
| `/api/safety/contacts/[id]` | PATCH | Sesión | Aceptar o quitar un contacto |
| `/api/safety/trip` | POST, DELETE | Sesión | Salir y llegar |

### Nutrición y OCR (59)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/nutrition/advisor` | POST | Sesión | Consejos o tendencia redactados por la IA local |
| `/api/nutrition/allergies` | GET, PUT, DELETE | Sesión | Alergias e intolerancias (salud cifrada) |
| `/api/nutrition/day-plan` | GET | Sesión | Contexto del editor por unidades de un día |
| `/api/nutrition/day-target` | PUT, DELETE | Sesión | Marcar o quitar a mano el objetivo de una fecha |
| `/api/nutrition/day-view` | GET | Sesión | Todo lo que pinta `/nutrition` para un día |
| `/api/nutrition/diet-templates/apply` | POST | Sesión | Aceptar una plantilla de dieta |
| `/api/nutrition/energy` | GET | Sesión | Basal, semana con macros y borrador de calibración |
| `/api/nutrition/energy/calibration` | POST | Sesión | Aceptar la calibración del gasto |
| `/api/nutrition/entries` | GET, POST | Sesión | Diario: ver un día y añadir una toma |
| `/api/nutrition/entries/[id]` | PATCH, DELETE | Sesión | Marcar hierro u hora, o enviar a la papelera |
| `/api/nutrition/entries/bulk` | POST | Sesión | Copiar, mover o borrar varias tomas |
| `/api/nutrition/fasting` | GET, POST | Sesión | Ayuno: estado e inicio |
| `/api/nutrition/fasting/[id]` | PATCH, DELETE | Sesión | Parar, editar o borrar un ayuno |
| `/api/nutrition/fasting/schedule` | PUT, DELETE | Sesión | Horario previsto de ayuno |
| `/api/nutrition/foods` | GET, POST | Sesión | Alimentos propios |
| `/api/nutrition/foods/[id]` | DELETE | Sesión | Borrar un alimento propio |
| `/api/nutrition/goals` | GET, POST | Sesión | Objetivos de nutrición por fecha de vigencia |
| `/api/nutrition/informe/pdf` | GET | Sesión | Informe de nutrición en PDF |
| `/api/nutrition/label` | POST | Sesión | Foto de etiqueta → borrador de alimento (IA local) |
| `/api/nutrition/meal-templates` | GET, POST | Sesión | Comidas favoritas |
| `/api/nutrition/meal-templates/[id]` | DELETE | Sesión | Borrar una favorita |
| `/api/nutrition/meal-templates/[id]/apply` | POST | Sesión | Anotar una favorita en un día |
| `/api/nutrition/meal-text` | POST | Sesión | Comida descrita por voz o texto → borrador |
| `/api/nutrition/meals/copy` | POST | Sesión | Repetir la comida de otro día |
| `/api/nutrition/measure-adjust` | GET | Sesión | Borrador de kcal según medidas |
| `/api/nutrition/measure-adjust/accept` | POST | Sesión | Aceptar ese ajuste |
| `/api/nutrition/menus` | GET | clienta | Menús recibidos |
| `/api/nutrition/menus/[id]` | GET | clienta | Detalle de un menú recibido |
| `/api/nutrition/menus/[id]/accept` | POST | clienta | Aceptar el menú, entero o por días |
| `/api/nutrition/menus/[id]/reject` | POST | clienta | Rechazar un menú |
| `/api/nutrition/pantry` | GET, POST | Sesión | Despensa: listar, añadir y pasar lo comprado |
| `/api/nutrition/pantry/[id]` | PATCH, DELETE | Sesión | Cambiar o borrar un artículo |
| `/api/nutrition/photo` | POST | Sesión | Foto de la comida → borrador |
| `/api/nutrition/plan` | GET, POST | Sesión | Plan semanal de comidas |
| `/api/nutrition/plan/[id]` | DELETE | Sesión | Borrar una comida del plan |
| `/api/nutrition/plan/accept` | POST | Sesión | Aceptar una propuesta de semana |
| `/api/nutrition/plan/shopping` | POST | Sesión | Lista de la compra de la semana planificada |
| `/api/nutrition/plan/suggest` | POST | Sesión | Propuesta de semana con tus recetas (IA, borrador) |
| `/api/nutrition/products/[barcode]` | GET | Sesión | Buscar por código de barras |
| `/api/nutrition/recipes` | GET, POST | Sesión | Recetas con macros |
| `/api/nutrition/recipes/[id]` | DELETE | Sesión | Borrar una receta |
| `/api/nutrition/recipes/[id]/use` | POST | Sesión | Anotar una receta o guardarla como favorita |
| `/api/nutrition/recipes/draft` | POST | Sesión | Texto de receta → borrador (IA local) |
| `/api/nutrition/recipes/photo` | POST | Sesión | Foto de receta o plato → borrador (IA local) |
| `/api/nutrition/recurring` | GET, POST | Sesión | Elementos recurrentes |
| `/api/nutrition/recurring/[id]` | PATCH, DELETE | Sesión | Editar o borrar un recurrente |
| `/api/nutrition/recurring/[id]/resolve` | POST | Sesión | «Anotar» u «Hoy no» sobre el borrador del día |
| `/api/nutrition/search` | GET | Sesión | Buscar productos (catálogo local y OpenFoodFacts) |
| `/api/nutrition/shares` | GET, POST | Sesión | Alimentos y recetas compartidos |
| `/api/nutrition/shares/[id]` | PATCH, DELETE | Sesión | Aceptar, rechazar o revocar un envío |
| `/api/nutrition/shares/claim` | POST | Sesión | Canjear un enlace de un solo uso |
| `/api/nutrition/shopping` | GET, POST, DELETE | Sesión | Lista de la compra |
| `/api/nutrition/shopping/[id]` | PATCH | Sesión | Marcar un artículo |
| `/api/nutrition/sweat` | GET, POST | Sesión | Pruebas de tasa de sudoración |
| `/api/nutrition/sweat/[id]` | DELETE | Sesión | Borrar una prueba |
| `/api/nutrition/water` | GET, POST, DELETE | Sesión | Agua del día |
| `/api/nutrition/weight-goal` | GET, PUT, DELETE | Sesión | Peso objetivo con barreras fijas |
| `/api/ocr/label` | POST | Sesión | Leer la tabla nutricional de una foto |
| `/api/ocr/receipt` | POST | Sesión | Leer un ticket o factura |

### Finanzas (36)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/finance/accounts` | GET, POST | Sesión | Listar y crear cuentas de dinero |
| `/api/finance/accounts/[id]` | PATCH | Sesión | Archivar o reactivar una cuenta |
| `/api/finance/budgets` | GET, POST, PUT | Sesión | Ver y fijar presupuestos |
| `/api/finance/budgets/[id]` | DELETE | Sesión | Quitar el presupuesto de un mes en adelante |
| `/api/finance/cashflow` | GET | Sesión | Ingresos y gastos por mes |
| `/api/finance/categories` | GET, POST | Sesión | Listar y crear categorías |
| `/api/finance/category-rules` | GET | Sesión | Reglas de categoría aprendidas |
| `/api/finance/category-rules/[id]` | DELETE | Sesión | Borrar una regla de categoría |
| `/api/finance/deadlines` | GET, POST | Sesión | Plazos (inscripciones, licencia, becas) |
| `/api/finance/deadlines/[id]` | PATCH, DELETE | Sesión | Editar o borrar un plazo |
| `/api/finance/history` | GET | Sesión | Histórico filtrado de movimientos |
| `/api/finance/import` | POST | Sesión | Importar un extracto (CSV o Norma 43) |
| `/api/finance/import/profiles` | GET, POST, DELETE | Sesión | Mapeos de columnas por banco |
| `/api/finance/overview` | GET | Sesión | Datos de la portada de Finanzas |
| `/api/finance/price-changes/[id]` | POST | Sesión | Marcar como visto un aviso de subida de precio |
| `/api/finance/receipts/[id]` | GET, DELETE | Sesión | Ver o borrar un justificante |
| `/api/finance/savings` | GET, POST | Sesión | Metas de ahorro con su cuota mensual |
| `/api/finance/savings/[id]` | PATCH, DELETE | Sesión | Editar o borrar una meta |
| `/api/finance/savings/[id]/entries` | POST | Sesión | Apuntar una aportación o retirada |
| `/api/finance/savings/[id]/entries/[entryId]` | DELETE | Sesión | Borrar una aportación |
| `/api/finance/season-budget` | GET, PUT | Sesión | Presupuesto de la temporada deportiva |
| `/api/finance/shared` | GET, POST | Sesión | Grupos de gastos compartidos (quién debe a quién) |
| `/api/finance/shared/[id]` | PATCH, DELETE | Sesión | Editar o borrar un grupo y sus personas |
| `/api/finance/shared/[id]/movements` | POST | Sesión | Apuntar un gasto del grupo o un pago |
| `/api/finance/shared/[id]/movements/[movementId]` | DELETE | Sesión | Borrar un apunte del grupo |
| `/api/finance/spending` | GET | Sesión | Gasto por categoría |
| `/api/finance/subscriptions` | GET, POST | Sesión | Suscripciones: listar y crear |
| `/api/finance/subscriptions/[id]` | PATCH | Sesión | Cambiar importe, fecha o pausar |
| `/api/finance/subscriptions/detected` | GET, POST | Sesión | Cobros repetidos propuestos y descartarlos |
| `/api/finance/subscriptions/run` | POST | Sesión | Contabilizar los cobros vencidos |
| `/api/finance/transactions` | GET, POST | Sesión | Listar y crear movimientos |
| `/api/finance/transactions/[id]` | PUT, PATCH, DELETE | Sesión | Editar, marcar como deportivo o enviar a la papelera |
| `/api/finance/transactions/[id]/category` | PUT | Sesión | Cambiar la categoría y aprender la regla |
| `/api/finance/transactions/[id]/receipts` | POST | Sesión | Subir un justificante |
| `/api/finance/trips` | GET, POST | Sesión | Viajes de competición |
| `/api/finance/trips/[id]` | PATCH, DELETE | Sesión | Editar, reembolsar, enlazar gastos, huso horario o borrar |

### Estudio e IA de apuntes (57)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/ai/ask` | POST | Sesión | Preguntar a tus datos de entreno (resumen numérico, sin salud) |
| `/api/ai/coach/weekly` | GET, POST | Sesión · coach: REPORTS | Ver informes semanales, vista previa del resumen y generar uno |
| `/api/ai/documents` | GET, POST | Sesión | Listar apuntes y subir uno (PDF, TXT, MD o DOCX) |
| `/api/ai/documents/[id]` | DELETE | Sesión | Borrar un apunte |
| `/api/ai/documents/[id]/retry` | POST | Sesión | Reintentar un apunte que falló |
| `/api/ai/documents/status` | GET | Sesión | Estado ligero de varios apuntes |
| `/api/ai/flashcards/[id]` | PATCH, DELETE | Sesión | Editar o borrar una tarjeta (dueña del mazo) |
| `/api/ai/flashcards/[id]/review` | POST | Sesión | Anotar un repaso (FSRS), con nota de 0 a 5 |
| `/api/ai/flashcards/decks` | GET | Sesión | Mazos propios y compartidos conmigo |
| `/api/ai/flashcards/decks/[id]` | DELETE | Sesión | Borrar un mazo (dueña) |
| `/api/ai/flashcards/decks/[id]/shares` | GET, POST, DELETE | Sesión | Compartir un mazo, dejar de compartirlo o abandonarlo |
| `/api/ai/flashcards/due` | GET | Sesión | Tarjetas que tocan hoy, con tope diario |
| `/api/ai/flashcards/generate` | POST | Sesión | Generar tarjetas desde un apunte |
| `/api/ai/study/adapt` | POST | Sesión | Resumen para TDAH, esquema o informe desde un apunte |
| `/api/ai/study/adapt/save` | POST | Sesión | Guardar el resultado como apunte nuevo |
| `/api/ai/study/chat` | POST | Sesión | Preguntar sobre los apuntes con citas (RAG) |
| `/api/ai/study/chunk` | POST | Sesión | Partir un apunte o tema en micro-pasos |
| `/api/ai/study/pack` | POST | Sesión | Lanzar el paquete de estudio de un tema |
| `/api/ai/study/pack/[topicId]` | GET | Sesión | Estado del paquete de un tema |
| `/api/ai/study/practice` | POST | Sesión | Proponer ejercicios con pistas |
| `/api/ai/study/practice/review` | POST | Sesión | Corregir con IA el código escrito (no se ejecuta) |
| `/api/ai/study/quest` | POST | Sesión | Preguntas de un nivel del Modo Juego |
| `/api/ai/study/self-test` | POST | Sesión | Redactar un test de autoevaluación |
| `/api/ai/study/threads` | GET | Sesión | Hilos de chat de estudio |
| `/api/ai/study/threads/[id]` | GET, DELETE | Sesión | Ver o borrar un hilo |
| `/api/ai/voice` | POST | Sesión | Texto dictado → borrador de sesión de fuerza |
| `/api/study/anki/import` | POST | Sesión | Importar un mazo `.apkg` |
| `/api/study/assignments` | GET, POST | Sesión | Trabajos y entregas |
| `/api/study/assignments/[id]` | PATCH, DELETE | Sesión | Editar o borrar una entrega |
| `/api/study/card-images/[id]` | GET | Sesión (dueña o mazo compartido) | Imagen de una tarjeta, descifrada al vuelo |
| `/api/study/card-notes` | POST | Sesión | Frase con huecos → tarjetas |
| `/api/study/card-notes/[id]` | PATCH, DELETE | Sesión | Editar o borrar una nota de tarjetas |
| `/api/study/card-notes/image` | POST | Sesión | Imagen con zonas tapadas → tarjetas |
| `/api/study/cards` | POST | Sesión | Tarjetas a mano |
| `/api/study/cards/import` | POST | Sesión | Tarjetas desde un resumen o paquete |
| `/api/study/classes` | GET, POST | Sesión | Horario y exámenes, con choques con entrenos |
| `/api/study/classes/[id]` | DELETE | Sesión | Borrar una clase o examen |
| `/api/study/classes/import` | POST | Sesión | Importar clases del `.ics` de la universidad |
| `/api/study/decks/[id]/anki` | GET | Sesión | Exportar un mazo a Anki |
| `/api/study/exam-plan` | GET, POST | Sesión | Ver y regenerar el plan hasta los exámenes |
| `/api/study/exam-plan/[id]` | PATCH | Sesión | Tachar un bloque |
| `/api/study/grades` | GET, POST | Sesión | Notas y media |
| `/api/study/grades/[id]` | PATCH, DELETE | Sesión | Editar o borrar una nota |
| `/api/study/manual` | POST | Sesión | Manual práctico en PDF desde los apuntes |
| `/api/study/micro-sessions` | GET, POST | Sesión | Sesiones de micro-pasos |
| `/api/study/mock-exam` | POST, PUT | Sesión | Examen simulado |
| `/api/study/modules` | GET, POST | Sesión | Asignaturas |
| `/api/study/modules/[id]` | GET, PATCH, DELETE | Sesión | Ver, editar o borrar una asignatura |
| `/api/study/modules/[id]/documents` | POST, DELETE | Sesión | Asignar o quitar un apunte |
| `/api/study/modules/[id]/exam-format` | GET, PUT | Sesión | Formato de examen |
| `/api/study/modules/[id]/plan` | GET, POST | Sesión | Borrador y aceptación de la ruta de estudio |
| `/api/study/modules/[id]/topics` | POST | Sesión | Añadir un tema |
| `/api/study/quest-progress/[moduleId]` | GET, PUT, DELETE | Sesión | Progreso del Modo Juego |
| `/api/study/self-test-history/[moduleId]` | GET, POST | Sesión | Historial de autoevaluación |
| `/api/study/sessions` | GET, POST | Sesión | Horas de estudio |
| `/api/study/sessions/[id]` | DELETE | Sesión | Borrar un bloque de estudio |
| `/api/study/topics/[id]` | PATCH, DELETE | Sesión | Editar o borrar un tema |

### Entrenadora y clubes (47)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/clubs` | GET, POST | Sesión | Mis clubes e invitaciones; crear un club (solo COACH o ADMIN) |
| `/api/clubs/[id]/events` | GET, POST | miembro · crear: staff del club | Listar y crear eventos (también semanales) |
| `/api/clubs/[id]/events/[eventId]` | PATCH, DELETE | staff del club | Editar o borrar un evento, o la serie desde él |
| `/api/clubs/[id]/events/[eventId]/attendance` | PUT | staff del club | Pasar lista |
| `/api/clubs/[id]/events/[eventId]/ics` | GET | miembro | `.ics` de un evento |
| `/api/clubs/[id]/events/[eventId]/response` | PUT | miembro | Responder sí, no o quizá (con aforo y espera) |
| `/api/clubs/[id]/events/[eventId]/rides` | PUT | miembro (mayor de 18 o staff) | Ofrecer coche |
| `/api/clubs/[id]/events/[eventId]/rides/[rideId]` | DELETE | miembro | Quitar un coche |
| `/api/clubs/[id]/events/[eventId]/rides/[rideId]/seat` | PUT, DELETE | miembro (mayor de 18 o staff) | Ocupar o dejar plaza |
| `/api/clubs/[id]/fees` | GET, POST | atleta: las suyas · ADMIN del club: todas y alta | Cuotas del club (solo apuntes) |
| `/api/clubs/[id]/fees/[feeId]` | PATCH | ADMIN del club | Marcar una cuota como pagada o pendiente |
| `/api/clubs/[id]/members` | POST | staff: ADMIN del club | Invitar por correo |
| `/api/clubs/[id]/members/[memberId]` | PATCH, DELETE | propia o ADMIN del club | Aceptar, conceder permisos, cambiar rol, salir o expulsar |
| `/api/clubs/[id]/notices` | GET, POST | miembro · publicar: staff del club | Tablón de avisos (sin respuestas) |
| `/api/clubs/[id]/notices/[noticeId]` | DELETE | staff del club | Borrar un aviso |
| `/api/coach/athletes` | GET, POST | entrenadora | Cartera: fichas y atletas vinculados; crear una ficha |
| `/api/coach/athletes/[id]` | PATCH, DELETE | entrenadora de la ficha | Editar, archivar o borrar una ficha |
| `/api/coach/athletes/[id]/allergies` | GET | entrenadora con permiso de nutrición | Alergias de la clienta (solo lectura) |
| `/api/coach/athletes/[id]/claim` | GET, POST, DELETE | entrenadora de la ficha | Enlace de un solo uso para reclamar la ficha |
| `/api/coach/athletes/[id]/export` | GET | entrenadora de la ficha | Ficha entera en JSON (acceso y portabilidad) |
| `/api/coach/athletes/[id]/fees` | GET, POST | entrenadora de la ficha | Cuotas de la ficha |
| `/api/coach/athletes/[id]/fees/[feeId]` | PATCH, DELETE | entrenadora de la ficha | Cambiar o borrar una cuota |
| `/api/coach/athletes/[id]/fees/[feeId]/income` | POST | entrenadora de la ficha | Aceptar la cuota como ingreso propio |
| `/api/coach/athletes/[id]/marks` | POST | entrenadora de la ficha | Anotar una marca |
| `/api/coach/athletes/[id]/marks/[markId]` | DELETE | entrenadora de la ficha | Borrar una marca |
| `/api/coach/athletes/[id]/menus` | GET, POST | entrenadora o nutricionista con permiso | Menús para una clienta: listar y crear |
| `/api/coach/athletes/[id]/notes` | GET, POST | autora (profesional) | Notas privadas sobre una clienta |
| `/api/coach/athletes/[id]/notes/[noteId]` | PATCH, DELETE | autora (profesional) | Editar o borrar una nota |
| `/api/coach/athletes/[id]/nutrition` | GET | profesional con permiso de nutrición | Diario de la clienta (solo lectura) |
| `/api/coach/athletes/[id]/plan-links` | GET, POST | entrenadora de la ficha | Enlaces de solo lectura del plan |
| `/api/coach/athletes/[id]/plan-links/[linkId]` | DELETE | entrenadora de la ficha | Revocar un enlace del plan |
| `/api/coach/athletes/[id]/plan/pdf` | GET | entrenadora de la ficha | Plan de la ficha en PDF |
| `/api/coach/athletes/[id]/restriction` | PUT | entrenadora de la ficha | Limitar el tratamiento de la ficha (art. 18) |
| `/api/coach/athletes/[id]/sessions/[sessionId]` | PATCH | entrenadora de la ficha | Anotar el resultado de una sesión |
| `/api/coach/athletes/[id]/tests` | POST | entrenadora de la ficha | Anotar un test físico |
| `/api/coach/athletes/[id]/tests/[testId]` | DELETE | entrenadora de la ficha | Borrar un test |
| `/api/coach/links` | GET, POST | Sesión (invitar: COACH o ADMIN) | Vínculos como entrenadora y como atleta; invitar |
| `/api/coach/links/[id]` | PATCH | parte del vínculo | Aceptar, conceder permisos o revocar |
| `/api/coach/menus/[menuId]` | GET, PUT, DELETE | autora del menú | Ver, editar o borrar un menú propio |
| `/api/coach/menus/[menuId]/apply` | POST | entrenadora de la ficha | Aplicar el menú a una ficha sin cuenta |
| `/api/coach/menus/[menuId]/send` | POST | autora del menú | Enviar el menú a la clienta |
| `/api/coach/menus/[menuId]/withdraw` | POST | autora del menú | Retirar un menú enviado |
| `/api/coach/multi-plan` | GET, POST | entrenadora | Asignar un plan a varias atletas: vista previa y aplicar |
| `/api/coach/recovery-consent` | GET, POST | Sesión | Confirmar el consentimiento de recuperación pendiente |
| `/api/coach/videos/[id]` | GET | entrenadora con la que se comparte | Ver el vídeo compartido (sin descarga) |
| `/api/coach/videos/[id]/comments` | GET, POST | entrenadora con la que se comparte | Ver y añadir comentarios del vídeo |
| `/api/coach/videos/[id]/comments/[commentId]` | DELETE | autora del comentario | Borrar mi comentario |

### Avisos, integraciones y enlaces públicos (18)

| Ruta | Métodos | Permiso | Para qué |
|---|---|---|---|
| `/api/calendar/feed` | GET, POST, DELETE | Sesión | Estado, crear y revocar el enlace `.ics` |
| `/api/calendar/ics/[token]` | GET | Pública con token (límite por IP) | Calendario `.ics` |
| `/api/export/[kind]` | GET | Sesión (ficha: su entrenadora) | CSV de entreno, plan, finanzas, recuperación, nutrición o estudio |
| `/api/notifications` | GET, POST | Sesión | Bandeja de avisos; marcar todos como leídos |
| `/api/push` | GET | Sesión | Clave VAPID pública y número de dispositivos |
| `/api/push/snooze` | POST | Sesión | Recordar un aviso en 1 h |
| `/api/push/subscription` | POST, DELETE | Sesión | Dar de alta o baja un navegador |
| `/api/push/test` | POST | Sesión | Notificación de prueba |
| `/api/report/[token]` | GET | Pública con token (7 días) | Informe para la entrenadora (HTML sin JavaScript) |
| `/api/reports` | GET, POST | Sesión | Enlaces del informe |
| `/api/reports/[id]` | DELETE | Sesión | Revocar un enlace del informe |
| `/api/shared/health/[token]` | GET | Pública con token (7 días) | Resumen para médica o fisio |
| `/api/shared/plan/[token]` | GET | Pública con token | Plan de una ficha (HTML sin JavaScript) |
| `/api/shared/plan/[token]/ics` | GET | Pública con token | `.ics` del mismo enlace |
| `/api/strava` | GET, DELETE | Sesión | Estado de la conexión y desconectar |
| `/api/strava/callback` | GET | Sesión | Vuelta de Strava |
| `/api/strava/connect` | GET | Sesión | Empezar la conexión OAuth |
| `/api/strava/sync` | POST | Sesión | Importar actividades nuevas |

---

## 7. Pruebas

```bash
npm run typecheck && npm run lint
npx vitest run                       # unitarios; con DATABASE_URL, también los de integración (*.int.test.ts)
npm run build && sh scripts/dev/e2e.sh <suite|grupo>   # recorridos en Chromium (lista en package.json)
sh scripts/dev/e2e.sh all            # solo al cerrar versión
sh scripts/dev/test-migration.sh     # migración de la versión sobre una copia
npm run a11y:contrast                # contraste de colores
node scripts/third-party-notices.mjs --check
```

Sin `. ./.env.local`, `vitest` salta los tests de integración y puede dar un verde falso. Las E2E necesitan claves VAPID de CI en `.env.local`. Detalle de cada suite en [`.claude/rules/e2e.md`](.claude/rules/e2e.md).

La CI (`.github/workflows/ci.yml`) ejecuta:
- `npm audit` de producción, lint, tipos, tests, build y Semgrep;
- los tests de integración y las E2E contra PostgreSQL + pgvector (repartidas; no corre `e2e.sh all`);
- el **stack Docker real**: healthcheck, Trivy y SBOM, copia cifrada con restauración comprobada y `scripts/update.sh` con vuelta atrás forzada.

`src/test/api-auth.test.ts` falla si una ruta `/api` nueva no llama a `requireUser()`; las rutas con `[id]` deben probar el aislamiento entre cuentas.

**Sin probar contra los servicios reales:** IA real (solo con simulados), OpenFoodFacts desde CI, Strava y Google Drive.

---

## 8. Limitaciones conocidas y pendientes

- **Plan importado:** el lector de PDF está hecho para la maquetación «día a día» actual; la vista previa avisa de lo que no reconoce.
- **IA:** la calidad depende del modelo; los asistentes están probados con IA simulada. La voz y el dictado dependen del navegador.
- **Fotos, OCR y calendarios en PDF:** son propuestas para revisar. Un PDF escaneado se lee hasta la página 20.
- **Importar del reloj:** probado con ficheros generados, no con los de un reloj físico concreto.
- **OpenFoodFacts:** datos de la comunidad, a veces incompletos. BEDCA no se incluye por su licencia.
- **Strava:** lo importado no llega a la IA ni a la entrenadora; sondeo horario; sin probar contra la API real.
- **Vídeo:** un navegador no impide grabar la pantalla; las imágenes HEVC de un iPhone deben probarse en el dispositivo; los vídeos quedan fuera de las copias.
- **Sin red:** el registro de sesiones funciona si el formulario ya estaba abierto; abrir «+ Sesión» sin cobertura no guarda en el móvil (decisión de privacidad de `public/sw.js`).
- **Restaurar** una exportación: solo en una cuenta vacía; no todo vuelve (ver la cabecera de `src/lib/account/restore.ts`).
- **Saldo previsto:** ignora cuotas en otra moneda y no estima gasto diario.
- **Predicciones y avisos:** estadística sencilla sobre tus datos, no son diagnósticos. Las calibraciones de carga (`TSS_PER_HARD_SET`, etc.) no están validadas.
- **Notificaciones en iPhone:** solo con la PWA instalada.
- **Telegram:** funciona por sondeo (hasta 30 s de retraso).
- **Índice parcial `Exercise_global_name_key`:** Prisma no lo modela; revisarlo si cambia la versión de Prisma.
