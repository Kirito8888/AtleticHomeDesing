# Estado del proyecto (traspaso entre sesiones)

> Fichero corto que cada sesión lee primero (**≤ 80 líneas**). Aquí solo lo vigente; el detalle de cada bloque hecho está en `docs/estado-historico.md` (búscalo con `grep -n`).

## Dónde estamos (02/01/2027)
- **v3.29.0 en PR** (cuerpo 3D, catálogo de ejercicios y barra con discos; número propuesto): 7 PR encadenados, #315 a #321, que **fusiona David en ese orden**. Decisiones en `docs/roadmap-v3-29.md`. **No desplegar con la F4 (#318) fusionada y la F5 (#319) sin fusionar:** el desplegable tendría 861 ejercicios.
- **v3.28.1 en `main`.** El encargo v3.21 a v3.28 está fusionado (PR 304 a 311): fuerza, recuperación y general, finanzas, tarjetas, estudio y nutrición, clubes, atletismo y vídeo con la entrenadora. Funciones y decisiones en `docs/roadmap-v3-21.md`; omitidos, solo los puntos World Athletics (licencia).
- **`TERMS_VERSION` = `2027-01-03`** (subió en v3.23, v3.25, v3.26 y v3.28): al actualizar, cada persona acepta de nuevo las condiciones.
- **Servidor:** v3.18.0 es la última confirmada (28/12/2026). El servicio `backup` hace copia diaria con restauración verificada (historial de 14 días visto el 29/12/2026); el cron de `backup-lifeos.sh` ya no existe y no se repone. **Google Drive, sin probar contra el Google real.**
- **Última migración:** `20290801080000_v3_29_features`, cerrada con hash. Ni esta ni las de v3.19 a v3.28 constan desplegadas. Cómo saltar: `manual_docker_debian.md` § 8, «De v3.18 a v3.29 de una vez».
- **Documentación:** puesta al día con la v3.29.0; índice en `docs/README.md`.

## Probar en el iPhone (tras desplegar)
- **v3.29:** figura 3D (fluidez al girar y con «Ver el movimiento», batería, memoria tras entrar y salir varias veces), buscador sin cobertura y barra con tus discos. La CI no puede medirlo.
- **v3.28:** compartir un vídeo HEVC y verlo en el visor de la entrenadora; dejar de compartir.
- **v3.27:** superponer dos vídeos.
- **v3.26:** pasar lista, lista de espera y coche compartido.
- **v3.25:** escuchar un resumen, dictar una comida y receta desde foto, con tu modelo (solo probado con voz y modelo simulados).
- **v3.24:** repasar tarjetas e importar un mazo tuyo de Anki.
- **v3.23:** un extracto real de tu banco.
- **v3.22:** el número de avisos en el icono.
- **v3.21:** superseries sin cobertura.

## Siguiente bloque
- **Nada comprometido** tras la v3.29. Los roadmaps del atleta (AT1–AT14) y de nutrición (NC0–NC14) están terminados. De la Suite de entrenadora solo queda **E7** (respuesta por enlace sin cuenta), que **no se hace sin petición expresa**.
- **Vídeo de lanzamientos:** V1, V2 y V3 hechos. **V4 (seguimiento semiautomático), en prototipo:** con un vídeo real (en mano, nocturno, 25 fps) la cámara se compensa y la cola de la jabalina se sigue 3 fotogramas (cifras en `estado-historico.md`). **Antes de integrarlo:** dos vídeos más de la usuaria, uno de lado a 120–240 fps. Superponer, hecho en v3.27. Compartir uno a uno con la entrenadora, en v3.28. Fuera, sin autorizar: compartir de otra forma y tendencias. `TechnicalAttempt.videoUrl` sigue sin uso.

## Pendientes de la usuaria (no de código)
- **Decidir:** si las atletas de 14 a 17 pueden compartir vídeos (v3.28); la edad del coche compartido, hoy solo mayores de 18 (v3.26); y si «+ Sesión» debe funcionar sin red sin abrirla antes (v3.21).
- Resubir los adjuntos del Gem (`docs/gemini-gem.md`).
- **Abogado:** menores de 14 a 17 (también al compartir vídeos), menús sin titulación, notas privadas de profesional (art. 15), uso no comercial con cuotas, textos de `/legal/*` y `LICENSE`. Gestoría. Certificado de delitos sexuales si entrena a menores.
- Conectar Google Drive en Administración (v3.19) y comprobar que se abre una copia bajada de allí con la clave privada.
- Prueba con lector de pantalla (hasta entonces `/legal/accesibilidad` no se marca «conforme»).
- Comprobar que `AUTH_URL` se abre desde fuera de su red antes de repartir enlaces de fichas.
- Inscribir Atlenza en el Registro de la Propiedad Intelectual.

## Sin probar en el servidor real
- `harden-server.sh` (versión actual), `audit-server.sh` y la limpieza de `update.sh` (`prune-after-update.sh --dry-run` primero).
- Respaldo a Gemini con la IA local apagada, DOCX reales de Word, fotos HEIC de móvil y extractos reales de banco.

## Deuda conocida
- Comentario en `lib/ai/data-ai.ts` (dictado): dice que el audio no sale del móvil; lo transcribe el navegador y puede salir a su fabricante. La pantalla y la política ya lo dicen bien.
- La política (`/legal/privacidad`, IA) dice «resumen numérico sin nombre ni salud», pero el informe semanal del coach envía sueño, VFC, FC en reposo, DOMS y readiness. Pendiente de decisión de la usuaria.
- `router.refresh()`: 218 usos (O16; por zonas, hecho en Finanzas y Nutrición). Medir antes y después con `scripts/dev/perf.sh`.
- Índices de O14 que faltan: `TrainingCycle(parentId)`, `TrainingSession(userId, startedAt)`. Sin lentitud medida: van en la migración que haga falta por otro motivo.
- Ficheros largos, a partir cuando toque trabajar en ellos: `settings/page.tsx`, `finance-forms.tsx`, `training/service.ts`.
- `unpdf` pide Node ≥ 24 y se usa Node 22 (fin de mantenimiento 30/04/2027; plan en `docs/arquitectura.md`).
- `lib/ai/sm2.ts`: sin uso desde v3.24 (FSRS); se queda con sus tests hasta decidir si se borra.
- `jump-scan.ts` y `jump-detect.ts`: retirados de la pantalla (C1), sin uso; decidir si se hace la detección automática (V1 no los toca).

## Decisiones vigentes
- PWA, sin app Android/iOS. Sin Stripe, sin email (Telegram + push), sin chat, sin conexión bancaria. BEDCA fuera por licencia.
- LEAF-Q: cribado propio (`health/women.ts`). Strava y la salud cifrada fuera de la IA, de la entrenadora y del `.ics`.
- IA permitida sobre fichas, con la local primero y sin salud.
- Una sesión por bloque; cierre de versión con PR. La usuaria fusiona; Claude nunca.
- Toda ruta nueva que lea sesiones de otra persona entra en `strava/privacy.int.test.ts`.

## Trampas
- `e2e:hoy-atleta` falla entre las 23:00 y las 06:00 de Madrid (de noche «Ahora» no propone comida y no hay botón): repetir con `faketime` de día (`docs/como-trabajar.md`).
- Los tests de límite por IP (`security.mjs` §2, `v20e` §2) esperan a pasar el corte de la ventana fija (:00/:15/:30/:45; hora para `sharedReport`): un rojo ahí cerca del corte era el test, no la app (PR #144).
- `npm run test` sin `. ./.env.local` omite 48 ficheros de integración (falso verde).
- Las E2E necesitan VAPID en `.env.local`: sirven las claves solo-CI de `ci.yml`.
- `e2e.sh all` ya incluye `v25l` y `v25o` (v2.6.0); lanzarlo con `nohup … &` y vigilar `/tmp/e2e-all.out` (el aviso de «terminado» del lanzador no es el fin de las suites).
- Con `CHROMIUM_PATH` vacío Playwright usa el *headless shell*, donde las notificaciones salen bloqueadas y falla la suite base `e2e`: usar `CHROMIUM_PATH=/opt/pw-browsers/chromium`.
- `DATABASE_URL` en `.env.local` **sin comillas** (`serve.sh` vacía `RateLimitHit` leyéndola con `grep`; con comillas falla en silencio y el registro da «Demasiados intentos»).
- Un comando que contenga el texto `next-server` (p. ej. `pgrep -f`) hace que `e2e.sh` crea que ya hay servidor.
- En contenedor nuevo: `snapshot.sh --before 20270601080000_v2_6_features 20270602080000_v2_6_study_pack` antes de `test-migration.sh` (admite varias migraciones y `IF NOT EXISTS`; antes no, y la prueba salía verde sin probar nada).
- `.env.local` sin VAPID: copiar las claves solo-CI de `ci.yml`.
- `selftest.sh` se cuelga con stdin interactivo (usar `</dev/null`).
- `v25c` calculaba el lunes en UTC y fallaba los domingos entre ~23:00 y 24:00 UTC (ya es lunes en Madrid): arreglado con la fecha de Madrid; `v20b` ya usa también la fecha de Madrid (v2.6.1).
- **No desplegar `main` a mitad de versión:** la migración de la versión se regenera con el mismo nombre y Prisma no la reaplica (v2.5: servidores que actualizaron antes del 25/10 no tienen `StudyModule` y Estudio falla; reparación en `docs/migracion-v2-4-a-v2-5.md`).
- La BD `lifeos` del contenedor puede no tener `StudyModule` si se migró antes de regenerar la migración (`migrate status` dice «al día»): usar BD aparte (`create database …` + `migrate deploy` + `db seed`).
- Un test nunca adelanta el reloj en una limpieza global (`purgeTrash`, `purgeOrphan…`): borra lo de los tests en paralelo. Se envejecen las filas propias.
- En tests de BD, fechas relativas a hoy cuando el código filtra por `now`. Un detector de fugas por número no debe leer marcas de tiempo.
- Si se actualiza zod, relanzar `e2e:noeval` (usa `jitless` por la CSP). Lanzar las E2E también en sábado o domingo antes de cerrar versión (`docs/como-trabajar.md`).
- Un trabajo fallido de la cola se lee con `scripts/ops/queue-failed.sh` antes de suponer la causa.
