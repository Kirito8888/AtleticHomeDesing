@AGENTS.md

# Atlenza · instrucciones para Claude

Lee también `docs/estado.md` (versión, pendientes, decisiones y trampas). El detalle de cada bloque hecho está en `docs/estado-historico.md`: búscalo con `grep`, no lo leas entero. Cómo se trabaja: `docs/como-trabajar.md` (encargos preparados con el Gem de Gemini: `docs/gemini-gem.md`). Índice de documentos, vigentes e históricos: `docs/README.md`.

## Entorno (contenedor de la web)
El hook `scripts/dev/session-start.sh` deja listos Postgres 16 + pgvector (127.0.0.1:5432, BD `lifeos`),
`.env.local` de desarrollo, tesseract/poppler, dependencias, migraciones y seed. Si algo falla: `sh scripts/dev/session-start.sh`.
Para comandos que necesitan la BD: `set -a; . ./.env.local; set +a`.
Antes de vitest/E2E en un contenedor nuevo: `npm install` (el hook no siempre trae las dependencias nuevas, p. ej. `mammoth`)
y las claves VAPID solo-CI de `ci.yml` en `.env.local` (sin ellas fallan `e2e`/`e2e:security` por entorno, no por código).
**`npx vitest run` no necesita Chromium (AT14):** el PDF se prueba sin navegador (`lib/study/pdf-print.ts`); solo las E2E lo usan (`e2e.sh` lo busca en `/opt/pw-browsers`).

## Comandos
| Qué | Comando |
|---|---|
| Tipos / lint | `npm run -s typecheck` · `npm run -s lint` |
| Tests (unitarios + integración con BD) | `npx vitest run [ruta]` |
| E2E de un bloque | `npm run -s build && sh scripts/dev/e2e.sh e2e:v110` (suites en package.json) |
| E2E de una versión (grupos `v3.7`, `v3.8`, `v3.9`, `v3.10`, `v3.16`, `v3.17`, `v3.18`, `v3.21`, `v3.22`, `v3.23`, `v3.24`, `v3.25`, `v3.26`, `v3.27`, `v3.28`, `v3.29`; se mezclan con suites) | `npm run -s build && sh scripts/dev/e2e.sh v3.8` |
| Todas las E2E (solo al cerrar versión) | `sh scripts/dev/e2e.sh all` |
| Foto de la BD antes de cambiar el esquema | `sh scripts/dev/snapshot.sh` (o `--before <migración> […]` en bloques posteriores al A) |
| Migración de la versión (una por versión) | `sh scripts/dev/regen-mig.sh <AAAAMMDDhhmmss_v2_0_features>` |
| Probar la migración sobre copia | `sh scripts/dev/test-migration.sh` |
| Cerrar la migración de la versión (hash en `prisma/closed-migrations.json`) | `node scripts/dev/close-migration.mjs` |
| Medir rendimiento (AT12: «Hoy», `/training`, `/recovery`, `/nutrition`; dos pasadas) | `npm run -s build && sh scripts/dev/perf.sh --out docs/rendimiento-v3-10.md` |
| Diagnóstico del servidor (solo lectura; menú o `--all/--env/--web/--ops`) | `bash scripts/ops/doctor.sh` |
| Licencias | `node scripts/third-party-notices.mjs --check` |
| Contraste de tokens (claro, oscuro, `.hc`; lo pasa la CI) | `npm run a11y:contrast` (`-- --all` lista todos los pares) |
| Semgrep (lo pasa la CI; en local solo al cerrar) | `pip install -q semgrep && semgrep scan --config .semgrep.yml --error --metrics=off src prisma e2e` |

## Reglas fijas
- Commits con autor David Ornelas Luna <82316475+Kirito8888@users.noreply.github.com>; la IA solo como co-autora.
- Nunca: secretos o claves en el código, `.env*` (salvo `.env.example`), los PDF del plan, datos reales sin anonimizar,
  scraping, umbrales personales en el código (van en prefs), identificadores de modelo en el repo.
- **El repo es público:** nunca IPs, usuarios, rutas, dominios, nombres de equipos ni la topología real del servidor o del router,
  ni en docs, ni en tests, ni en mensajes de commit o PR. Usar marcadores (`USUARIO`, `IP_DEL_SERVIDOR`, `<RUTA>`).
- La recuperación (sueño, VFC, FC en reposo…) sin ámbito RECOVERY no entra en el prompt ni sale en el texto de la IA (`lib/ai/recovery-redact.ts`, informe semanal).
- La salud cifrada (ciclo, salud de la mujer, composición corporal ISAK `lib/health/isak*`) nunca va a la IA, al coach, al informe semanal ni al `.ics`. Lo importado de Strava (`notFromStrava`) no va a la IA ni a la entrenadora.
- `lib/ai/**` solo importa lo permitido: la lista cerrada es `FORBIDDEN` en `src/test/architecture.ts`. Un módulo nuevo con salud, energía, peso o datos privados se añade ahí. Sin dato = `null` o «sin datos», nunca 0.
- IA: si hay `LOCAL_AI_BASE_URL`, el servidor de IA local va primero (`lib/ai/local.ts`); la usuaria no quiere IA ajena por ahora: con `LOCAL_AI_ONLY=true` `aiFor` nunca devuelve otro proveedor (sin embeddings; local apagado → 503). Detalle en `docs/estado-historico.md`.
- La frase de autoría y uso no comercial vive en `src/lib/legal/notice.ts` y debe ser idéntica en `LICENSE`, `README.md`, `NOTICE` y la interfaz (`license.test.ts`); el texto legal es provisional, pendiente de revisión por un abogado.
- Recuperación y lesiones con entrenadora o club son salud (art. 9): `RECOVERY` nunca nace marcado (`DEFAULT_SHARED_SCOPES`) y solo cuenta con el consentimiento `COACH_RECOVERY` (`lib/coach/recovery-consent.ts`). Edad mínima 14 años. Al cambiar condiciones o política, subir `TERMS_VERSION`.
- Seguridad v3.0 D: ADMIN/COACH sin 2FA, pasada `STAFF_2FA_REQUIRED_FROM`, solo pueden configurarla (`requireUser` 403 `second_factor` + `SecondFactorGate`); `TRUSTED_PROXY_HOPS` (defecto 1) fija qué entrada de `X-Forwarded-For` es la IP; `AUTH_SECRET` es obligatorio en producción. Detalle en `docs/estado-historico.md`.
- Cadena de suministro (v3.0 E): las acciones de `.github/workflows/*` van solo por SHA completo con `# vX.Y.Z` y `permissions:` mínimo (lo vigila `src/test/workflows-pinned.test.ts`; Dependabot las actualiza); `lib/ai/**` no puede importar `lib/health/isak*|cycle*|women*` (`src/test/architecture.test.ts`). Detalle en `docs/arquitectura.md`.
- Control de acceso y abuso (v3.0 R): toda escritura (POST/PUT/PATCH/DELETE) cuenta contra `LIMITS.mutation` por usuaria dentro de `requireUser` (429; exentas solo `mutationLimitExempt` en `request-context.ts`: derechos RGPD y configuración de acceso); las rutas con cubo propio lo conservan además. Una ruta con `[id]` nueva debe clasificarse en `src/lib/auth/route-isolation.int.test.ts` (probada o excluida con motivo); **PENDIENTE está vacía desde v3.10.2 y no vuelve a crecer**: una ruta propia nueva se añade a `src/test/isolation-owned-routes.ts` con su caso en `route-isolation-owned.int.test.ts` (dos actores ajenos → 403/404, foto de lo de la dueña y control positivo de la dueña). Los fallos de acceso que salgan de auditorías se arreglan sin detallar el método en el repo.
- SSRF y copias locales (v3.0 S): las URL de proveedores escritas por usuarias se resuelven una vez y se conecta a esa IP (`lib/security/ssrf.ts`: `isPrivateAddress`, `pinnedFetch`); no volver a resolver el nombre. Las copias privadas del SW caducan a las 24 h y se purgan con 401 o redirección a `/login` (`public/sw.js`, `lib/offline/private-cache.ts`). `/offline` se guarda **con sus ficheros** (`precacheOffline`, v3.11) y «Reintentar» es un enlace, no un `onClick`: tiene que funcionar sin JavaScript.
- **Rotación de claves (v3.10.1):** toda columna cifrada con la clave de datos va en `tables` de `lib/security/rotate.ts`; en `schema.prisma` se marca con `// cifrado` (o se llama `*Sealed`) y `src/lib/security/rotate-coverage.test.ts` falla si falta en la rotación. Los ficheros cifrados nuevos, en `rotateFiles` de `reencryptAll`. Los de la papelera (`TrashItem.files`) también se rotan (v3.10.2).
- **Formularios con contraseña (v3.14):** siempre `method="post"` (o acción de servidor), también con `onSubmit`: sin JavaScript el navegador los envía por GET y la clave acaba en la URL. Lo vigila `src/test/password-forms.test.ts` y `e2e:security`.
- **Consentimiento de salud (v3.15, sin migración):** nada de salud se guarda sin `HEALTH` concedido **en su versión vigente** (`HEALTH_CONSENT_VERSION`); **la app nunca lo anota sola**: solo `POST /api/account/health-consent` con la casilla marcada. La barrera va por prefijo en `requireUser` (`needsHealthConsent` de `request-context.ts`: `/api/recovery`, `/api/health`, alergias, sudoración, peso objetivo, dolor de sesión): una ruta nueva de salud fuera de esos prefijos hay que añadirla; lo que no pasa por ahí (molestias en una sesión, cierre, token de Apple, restaurar) llama a `assertHealthConsent`. 403 `health_consent` → `HealthConsentHost` lo pide y `api()`/`sendOrQueue` reintentan una vez; la bandeja sin red **no descarta** el envío. Borrar siempre se puede. Retirar = `withdrawHealthConsent` (`health-erase.ts`): **una tabla de salud nueva va en `HEALTH_TABLES` y en el borrado** (`health-consent.int.test.ts` lo vigila). Edad: 14 años sin excepciones. Hoja para atletas sin cuenta: `/legal/fichas`. La versión de las condiciones es `TERMS_VERSION` (`lib/auth/constants.ts`). E2E `e2e:salud` (en `all`); `npm run user -- create --accept-terms` también lo concede.
- Rendimiento (AT13, v3.10): las lecturas que varios servicios de «Hoy» repiten van con `React.cache` (memo **por petición**; solo funciones de lectura que ninguna ruta escribe y vuelve a leer en el mismo render; «Aceptar» un escalón relee sin memo). **Un módulo que importa un componente de cliente no puede importar `zod`**: funciones puras y etiquetas van en módulos sin esquemas y el original las reexporta (`isoDate` vive en `lib/date-schema.ts`, no en `dates.ts`); lo vigila `src/test/client-zod.test.ts` para «Hoy», `/training`, `/recovery` y `/nutrition`.
- Sesión y proxy (AT13b, v3.10): **el proxy no consulta la BD** (`src/auth-proxy.ts`: solo firma y caducidad; configuración común en `src/auth.config.ts`). La revocación (`sessionVersion`, suspensión, cuenta borrada) se comprueba en `currentSession` (layout de `(app)` con `pageUser` antes de pintar nada, páginas) y en `requireUser` (API). Una página nueva en `(app)` hereda la comprobación del layout; una fuera de `(app)` con datos privados debe llamar a `pageUser`. «Con sesión no se ve /login» vive en el layout de `(auth)`, nunca en el proxy (bucle con un token revocado). Lo vigilan `src/test/proxy-auth.test.ts` y `e2e:sesion`.
- Deuda (AT14, v3.10, sin migración): **migraciones con convención escrita y vigilada** (`docs/arquitectura.md` § Migraciones; `src/test/migrations-closed.test.ts`): nombre `AAAAMMDDhhmmss_vX_Y[_Z]_motivo`, **las cerradas llevan su sha256 en `prisma/closed-migrations.json` y no pueden cambiar**, como mucho una abierta (la más nueva), reparaciones idempotentes y `EXPECTED_MIGRATION` = la última; al cerrar versión, `close-migration.mjs` (nunca reescribe un hash). **PDF:** HTML, opciones de impresión, pie, cola y pasadas del manual en `lib/study/pdf-print.ts` (sin navegador, `pdf-print.test.ts`); `pdf-render.ts` solo lanza Chromium; el render real se prueba en `e2e:v25o` (pie en cada página) y `e2e:asesor`. **`e2e.sh` con grupos por versión** (`V3_7`…`V3_10`; `src/test/e2e-groups.test.ts`: toda suite de package.json en `all` salvo `e2e:refresh-cost`). **`npm audit`:** política y decisiones vigentes en `docs/arquitectura.md` § Cadena de suministro (sin cambiar dependencias sin aprobación; el lock se escribe con npm 11, como Dependabot, para no perder los campos `libc`).
- Nada escribe en el plan sin confirmación (siempre borrador + aceptar).
- Migraciones solo aditivas; una por versión, regenerada con `regen-mig.sh`.
- **Una migración ya desplegada en el servidor no se amplía ni se edita nunca:** lo posterior va en una nueva, con `IF NOT EXISTS`. Antes de regenerar la de la versión, preguntar a la usuaria si la desplegó.
- La usuaria fusiona los PR; Claude nunca fusiona. Rama de trabajo: la que indique la sesión.
- Respuestas en español, como asesor crítico (ver preferencias de la usuaria).

## Reglas por área (`.claude/rules/`)
Se cargan solas al leer un fichero de esas rutas. **Al diseñar algo nuevo todavía no hay fichero que las cargue: lee antes la de su área.** Una regla nueva va en su área; aquí solo lo que vale para todo el repo.

| Área | Fichero |
|---|---|
| Apple Fitness, Apple Salud y series diarias | `.claude/rules/apple.md` |
| Eventos del club y recordatorios | `.claude/rules/clubes.md` |
| Entreno y registros sin red | `.claude/rules/sin-red.md` |
| Energía, macros, báscula, disponibilidad y peso | `.claude/rules/nutricion-energia.md` |
| Diario, alimentos, informes, gráficos, biometría, ayuno y asesor | `.claude/rules/nutricion-alimentos.md` |
| Estudio: tarjetas, FSRS, imágenes y Anki | `.claude/rules/estudio.md` |
| Finanzas: metas, previsión, suscripciones detectadas y gastos compartidos | `.claude/rules/finanzas.md` |
| Nutricionista, compartir, menús, alérgenos y notas privadas | `.claude/rules/nutricion-profesional.md` |
| Suite de entrenadora: atletas sin cuenta | `.claude/rules/fichas.md` |
| Seguimiento del atleta: reglas, lanzamientos, vuelta, fuerza, plan, exportar y competir | `.claude/rules/entreno.md` |
| Figura 3D, catálogo de ejercicios y barra con discos | `.claude/rules/figura.md` |
| Control de la mañana, dolor de sesión, medidas y fotos | `.claude/rules/recuperacion.md` |
| Exportación guiada de la cuenta | `.claude/rules/cuenta.md` |
| Copias, imágenes Docker y panel de administración | `.claude/rules/despliegue.md` |
| Migraciones: reparaciones y versiones cerradas | `.claude/rules/migraciones.md` |
| Suites E2E y notas de cierre por versión | `.claude/rules/e2e.md` |

## Versionado y documentación viva
- **Parche (x.y.Z):** arreglos y ajustes sin función nueva. **Menor (x.Y.0):** bloques y funciones pequeñas. **Mayor (X.0.0):** cambios estructurales o hitos grandes (arquitectura, esquema que rompe compatibilidad, rediseños).
- `package.json` se sube al **cerrar** la versión, no en cada bloque; la decisión del número final es de la usuaria.
- **Tras fusionar un PR de cierre:** la usuaria resube los adjuntos del Gem (`docs/gemini-gem.md`).
- **Cierre de versión y cambios de rutas/variables/migraciones:** actualizar el bloque «ACTUALIZAR EN CADA CIERRE DE VERSIÓN» de `scripts/ops/doctor.sh` (`EXPECTED_MIGRATION`, `PUBLIC_ROUTES`, `PRIVATE_PAGES`, `PRIVATE_API` [GET → 401], `POST_ONLY_API` [rutas que solo exportan POST: GET → 405; **una ruta solo-POST en `PRIVATE_API` da aviso falso**], `CRITICAL_KEYS`, ahora con `STAFF_2FA_REQUIRED_FROM`) y ampliar `scripts/ops/selftest.sh` si cambia su comportamiento. Una ruta nueva (o movida) sin reflejar ahí da avisos falsos en producción.
- **`docs/estado.md` ≤ 80 líneas:** al cerrar un bloque, lo suyo va en una línea y el detalle, arriba del todo en `docs/estado-historico.md`.
- **Tras cada cambio** (bloque, arreglo o dependencia) se actualizan siempre `CLAUDE.md` (o la regla de su área), `docs/estado.md` y `docs/como-trabajar.md` si lo cambiado les afecta, en el mismo commit.

## Verificación (proporcional, para gastar poco)
- **Cada bloque:** typecheck, lint, los tests de lo tocado y la suite E2E del bloque. Commit + push. Actualizar `docs/estado.md`.
- **Cierre de versión:** todo lo anterior + `e2e.sh all` + `test-migration.sh` + `close-migration.mjs` (si hubo migración) + Semgrep + licencias, CHANGELOG, guía,
  manual «De vX a vY», PR. La CI hace el resto: consultarla solo si avisa de un fallo y con salidas cortas.
- No leas ficheros enteros si basta un `grep -n` o un rango de líneas; no vuelques logs completos (usa `tail`).
