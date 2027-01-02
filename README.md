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

**Versión actual: v3.29.0** (02/01/2027). Qué cambió en cada versión: [`CHANGELOG.md`](CHANGELOG.md).

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · PostgreSQL 17 + pgvector · Prisma 7 · pg-boss · Docker Compose · IA opcional (servidor local, Gemini, compatible con OpenAI o Anthropic).

## Qué hace

| Apartado | Lo principal |
|---|---|
| **Hoy** | Qué toca, readiness, semáforo, avisos de «Mis reglas», próxima competición, hora de acostarse y atajos |
| **Entreno** | Fuerza (superseries y circuitos, tipos de serie, discos por lado, calentamiento por %, series semanales por grupo), 861 ejercicios con buscador, músculos en una figura 3D, barra con discos dibujada, técnica con vídeo, pista, talonamiento, tests, material, importar del reloj y de Apple |
| **Vídeo** | Vídeos de lanzamientos cifrados: comparar y superponer, medir ángulo y velocidad de salida, y compartir uno concreto con tu entrenador/a |
| **Plan y objetivos** | Ciclos y eventos, plan importado (PDF, Word o JSON) o propio, plan con IA en borrador, afinamiento, calendario `.ics` |
| **Salud** | Sueño, VFC y control de la mañana, molestias y vuelta por escalones, hábitos asociados con la recuperación, ciclo y salud de la mujer (cifrados) |
| **Nutrición** | Diario con alimentos propios y de laboratorio, escáner, objetivos por día, informes, gasto y disponibilidad, comida por voz o foto, despensa, alérgenos y menús de nutricionista |
| **Estudio** | Apuntes (RAG), tarjetas con FSRS, huecos, imágenes tapadas y Anki, escuchar el resumen, mapa mental, plan hasta el examen |
| **Finanzas** | Partida doble, presupuestos, suscripciones, extractos, metas, saldo previsto, patrimonio, gastos compartidos y viajes con cambio de huso |
| **Clubes y entrenadora** | Eventos semanales, aforo y lista de espera, asistencia, tablón y coche compartido; fichas de atletas sin cuenta, cuotas y planes |
| **Ajustes** | Mis reglas, IA propia, 2FA y llaves de acceso, privacidad (exportar, limitar, borrar), notificaciones y copias (administración) |

El detalle de cada función está en la [guía de usuario](docs/guia-usuario.md).

## Documentación

Índice completo, con lo vigente y lo histórico: [`docs/README.md`](docs/README.md).

| Para… | Lee |
|---|---|
| Usar la app | [`docs/guia-usuario.md`](docs/guia-usuario.md) |
| Instalarla o actualizarla | [`manual_docker_debian.md`](manual_docker_debian.md) |
| Entender cómo está hecha | [`docs/arquitectura.md`](docs/arquitectura.md) y [`manual_backend.md`](manual_backend.md) (API completa) |
| Contribuir o probar en local | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Avisar de un fallo de seguridad | [`SECURITY.md`](SECURITY.md) |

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
- E2E: compila (`npm run build`) y lanza `sh scripts/dev/e2e.sh <suite o grupo>`; lista en `package.json` y [`.claude/rules/e2e.md`](.claude/rules/e2e.md).

## Privacidad

El repositorio es público; tus datos no. Ninguna credencial va en el código: todo por variables de entorno. Los tests usan datos sintéticos.

- **Copias:** cifradas con tu clave pública.
- **IA:** desactivada hasta que la autorizas; con `LOCAL_AI_ONLY=true` nada sale a proveedores externos.
- **Salud cifrada** (ciclo, salud de la mujer, composición corporal): nunca va a la IA ni a la entrenadora.
- **Salud:** no se guarda nada sin tu consentimiento de salud.
- **Vídeos:** solo los ve su dueña, salvo el que comparte a propósito.
- **Enlaces compartidos:** secretos, con caducidad o revocables.

## Archivos clave

| Archivo | Qué es |
|---|---|
| `prisma/schema.prisma` · `prisma/migrations/` | Modelo de datos y migraciones, siempre aditivas |
| `src/lib/training/` | Motor de carga (`tss.ts`, `pmc.ts`, `readiness.ts`), importar del reloj |
| `src/lib/planning/plan-import/` | Lector del plan en PDF (`parse.ts`), versiones (`rules.ts`) e importación (`service.ts`) |
| `src/lib/{nutrition,finance,study,ai,coach,clubs,managed,security,push,jobs}/` | Servicios de cada módulo |
| `src/app/api/**/route.ts` | API REST (referencia en `manual_backend.md` § 6) |
| `src/proxy.ts` · `src/auth.ts` | Páginas protegidas + CSP con nonce · login con límites, 2FA y revocación |
| `docker-compose.yml` | `web`, `db` y, por perfiles, `migrate`, `backup` y `pgadmin` |
| `scripts/update.sh` · `deploy/` | Actualizar con vuelta atrás · copias cifradas y fail2ban |
| `.github/workflows/` | Lint, tipos, tests, build, Semgrep, E2E y stack Docker real |
