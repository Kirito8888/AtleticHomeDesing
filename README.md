# Atlenza

PWA personal para un atleta (pista, saltos y lanzamientos) que junta en una sola app:
- **entrenamiento:** fuerza, técnica y carga (PMC), recuperación y planificación;
- **nutrición**, **finanzas** y **estudio con IA**.

Pensada para el móvil y autoalojada en tu propio servidor.

> **© 2026 David Ornelas Luna · proyecto personal para uso personal y no comercial · todos los derechos reservados**
> Este repositorio es público para que se pueda ver, pero **usar, instalar, copiar, modificar o
> distribuir Atlenza requiere permiso previo y por escrito del autor**. Para pedirlo, abre una
> [issue](https://github.com/Kirito8888/AtleticHomeDesing/issues). Condiciones completas en
> [`LICENSE`](LICENSE); componentes de terceros en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
> No es «open source»: es código visible con todos los derechos reservados.
> *Texto legal provisional, pendiente de revisión por un abogado.*

**Versión actual: v3.3.0**: energía y macros adaptativos (basal con ISAK o fórmulas, objetivo diario con las kcal de cada sesión, plan de macros por días en g, kcal o %) y fichas de atletas sin cuenta en una cartera única para la entrenadora (importar un Word de mesociclo; migración aditiva `v3_3_features`). (v3.2.0: entreno sin red (series, comidas, agua y hábitos con bandeja y borradores), eventos del club con asistencia y recordatorios (y `.ics`), gasto energético adaptativo, exportación guiada por módulos con pie de autoría, tope diario de flashcards, importación de `export.xml` de Apple, y los rediseños de Entreno, Nutrición, Clubes, Finanzas y Estudio (una acción principal, detalle plegado, objetivos ≥ 44 px). Migración aditiva `v3_2_features`. (v3.0.1-preview: Apple Fitness (entrenos del reloj → bandeja de borradores) y Apple Salud (sueño, VFC, FC en reposo y peso por día, con avisos de conflicto) por token personal y Atajos, con diagnóstico en Ajustes; migración aditiva `v3_1_features`. (v3.0.0-preview: núcleo de v3.0 (2FA obligatoria para ADMIN/COACH con fecha de corte, recuperación como dato de salud con consentimiento, endurecimiento de acceso y SSRF, accesibilidad WCAG 2.2 AA con declaración parcial, «Hoy» con acción principal, navegación por intención, macros por tipo de sesión e importación de historial). Sin migraciones; los rediseños de verticales quedan pendientes.) (v2.11: Finanzas, práctica y rendimiento (editar transferencias y asientos partidos, archivar cuentas, atajos de categorías, práctica guiada de ejercicios en Estudio, fecha de examen sugerida, cola de PDF acotada, refresco por zonas y varias optimizaciones). Sin migraciones. (v2.10: Entreno y Nutrición (precarga y descanso automático en fuerza, frases que explican la disposición y el PMC, editar todas las semanas con vista previa y citas en la IA de planificación, menús por toma y alimentos recientes). Sin migraciones. (v2.9: datos entre dispositivos e índices (composición corporal ISAK con somatocarta y 4 masas, histórico de autoevaluación y micro-pasos en tu cuenta, ruta de estudio volcada al plan del día, un solo temporizador que anota las horas de estudio, índices en comentarios, auditoría, avisos y búsqueda de alimentos). Una migración aditiva. (v2.8: estudio sin fricción (editar Resumir/Informe antes de guardar, flashcards sin duplicados, reiniciar partida y tutorial en el Modo Juego, sondeo ligero de `/study`). Sin migraciones. v2.7: servidor de IA local primero (opcionalmente solo local con `LOCAL_AI_ONLY`), apuntes en DOCX, fotos grandes reducidas antes de la IA, tiempos de IA acotados, carga de entrenamiento y extractos bancarios en lote, y la recuperación fuera del texto del informe semanal para quien no tiene ese permiso. Sin migraciones. (v2.6: paquete de tema por IA, Modo Juego con desarrollo y examen final. v2.5: finanzas en el móvil, estudio con TDAH, rutinas con ciencia y refuerzo de seguridad. v2.4: perfil fuerza-velocidad y auditoría del staff. v2.3: navegación agrupada.) Ver [`CHANGELOG.md`](CHANGELOG.md).

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · PostgreSQL 17 + pgvector · Prisma 7 · pg-boss · Docker Compose · IA de cada usuario (Gemini, compatible con OpenAI o Anthropic; opcional).

## Qué hace

| Módulo | Lo principal |
|---|---|
| **Inicio** | Readiness, forma (CTL/ATL/TSB, ACWR), «Hoy toca», **avisos de «Mis reglas»** (también para combinadas), próxima competición, nutrición, finanzas y tareas |
| **Entreno** | Fuerza con temporizador y plantillas, técnica intento a intento (con vídeo contado), pista, **medidor de salto con vídeo, perfil F-V (Samozino) y «Sugerir fotogramas» (experimental)**, **sesiones mixtas**, importar del reloj, **tabla de RM, serie de test y APRE**, semana L–D con tope de lanzamientos, 3 mejores por implemento, marcas personales |
| **Planificación** | Calendario con ciclos, eventos y tareas; **importar el plan en PDF** con versiones; plan del día con **kg desde tu RM** y registrar desde el plan; **modo competición** (checklist y hoja de intentos); calendario .ics |
| **Recuperación** | Sueño, VFC y FC en reposo → readiness; **control rápido** (squeeze, talón, salto); molestias y lesiones; **Mi ciclo** (opcional, cifrado) |
| **Nutrición** | OpenFoodFacts y escáner de códigos de barras, comidas favoritas, **hidratos según el día del plan** |
| **Finanzas** | Partida doble, presupuestos, suscripciones, importar extractos sin duplicados, **gastos deportivos por temporada** |
| **Atlenza IA** | **Crear tu planificación** con un cuestionario sin escribir; chat sobre tus apuntes (RAG), flashcards, coach semanal. Solo con tu consentimiento |
| **Clubes** | Cuotas y staff con roles (el cambio de rol queda en la Actividad); pertenecer no da acceso: la atleta elige qué comparte |
| **Ajustes** | Mis reglas, 2FA, notificaciones y recordatorios, informe para la entrenadora, permisos del entrenador, exportar y borrar tus datos |

## Documentación

| Para… | Lee |
|---|---|
| Usar la app (incluido importar tu plan) | [`docs/guia-usuario.md`](docs/guia-usuario.md) |
| Instalarla o actualizarla en Debian con Docker | [`manual_docker_debian.md`](manual_docker_debian.md) (actualizar: § 8) |
| Entender cómo está hecha | [`docs/arquitectura.md`](docs/arquitectura.md) → [`manual_backend.md`](manual_backend.md) (API, fórmulas, RAG) |
| Contribuir o probar en local | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Avisar de un fallo de seguridad | [`SECURITY.md`](SECURITY.md) |
| Ver qué cambió en cada versión | [`CHANGELOG.md`](CHANGELOG.md) |
| Seguimiento del atleta (plan v3.7–v3.10) | [`docs/roadmap-atleta.md`](docs/roadmap-atleta.md) (prompts: [`docs/roadmap-atleta-prompts.md`](docs/roadmap-atleta-prompts.md)) |

## Inicio rápido

**Producción** (Debian + Docker; detalle en el manual):

```bash
cp .env.example .env.production   # rellena secretos y AUTH_URL
alias dc='docker compose --env-file .env.production'
dc up -d db && dc --profile tools run --rm --build migrate && dc up -d --build web
dc --profile tools run --rm migrate npm run user -- create tu@email   # primer usuario
./scripts/update.sh                                                   # actualizar (copia previa + vuelta atrás automática)
```

**Desarrollo:**

```bash
cp .env.example .env.local
APP_ENV_FILE=.env.local docker compose --env-file .env.local up -d db
npm install && npx prisma migrate deploy && npm run db:seed
npm run dev
```

Comprobaciones:
- `npm run lint`, `npm run typecheck` y `npm test` (con `DATABASE_URL`, también los de integración);
- con la app arrancada: `npm run e2e`, `npm run e2e:plan` y `npm run e2e:security`.

## Privacidad

El repositorio es público; tus datos no. Ninguna credencial va en el código: todo por variables de entorno.

Los tests usan datos sintéticos; tu plan, tus métricas y tus extractos solo entran por la app, en tu servidor:
- **Copias:** se cifran con tu clave pública.
- **IA:** desactivada hasta que la autorizas.
- **Plan en PDF:** los ficheros no se guardan tras importarlos.
- **Ciclo menstrual:** cifrado en la BD, nunca se envía a la IA ni lo ve la entrenadora.
- **Enlaces compartidos** (.ics, informe): secretos, revocables y sin datos de salud.

## Archivos clave

| Archivo | Qué es |
|---|---|
| `prisma/schema.prisma` · `prisma/migrations/` | Modelo de datos y migraciones, siempre aditivas |
| `src/lib/training/` | Motor de carga (`tss.ts`, `pmc.ts`, `readiness.ts`), importar del reloj |
| `src/lib/planning/plan-import/` | Lector del plan en PDF (`parse.ts`), versiones (`rules.ts`) e importación (`service.ts`) |
| `src/lib/{nutrition,finance,ai,security,push,jobs}/` | Servicios de cada módulo |
| `src/app/api/**/route.ts` | API REST (referencia en `manual_backend.md` § 6) |
| `src/proxy.ts` · `src/auth.ts` | Páginas protegidas + CSP con nonce · login con límites, 2FA y revocación |
| `docker-compose.yml` | `web`, `db` y, por perfiles, `migrate`, `backup` y `pgadmin` |
| `scripts/update.sh` · `deploy/` | Actualizar con vuelta atrás · copias cifradas y fail2ban |
| `.github/workflows/ci.yml` | Lint, tipos, tests, build, Semgrep, E2E y stack Docker real |
