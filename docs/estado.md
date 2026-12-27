# Estado del proyecto (traspaso entre sesiones)

> Fichero corto que cada sesión lee primero (**≤ 80 líneas**). Aquí solo lo vigente; el detalle de cada bloque hecho está en `docs/estado-historico.md` (búscalo con `grep -n`).

## Dónde estamos (27/12/2026)
- **v3.17.0 en PR** (bloque V2, comparar vídeos; migración `20280801080000_v3_17_features`, cerrada). Número propuesto [Suponiendo]. **Sin probar en iPhone:** dos HEVC a 240 fps a la vez (guía en `docs/migracion-v3-16-a-v3-17.md`).
- **`main` está en v3.16.0** (bloque V1, vídeo de lanzamientos; PR #290). Número propuesto [Suponiendo]; lo decide la usuaria.
- **v3.16.1 en PR** (parche sin migración, número propuesto [Suponiendo]): `backup-lifeos.sh` y `update.sh` no copian sin clave age salvo `--sin-cifrar`; `doctor.sh --ops` avisa de volcados en claro y claves privadas age. Sin E2E: solo cambian scripts del servidor.
- **Servidor:** v3.16.0 desplegada (27/12/2026; `doctor` con 0 errores, proxy a 64 MB, copias sin vídeos). Vídeo de lanzamientos comprobado por la usuaria en iPhone con iOS 27.
- **Última migración:** `20280801080000_v3_17_features`, cerrada con hash. No hay ninguna abierta.
- **Limpieza (27/12/2026):** documentación y código muerto; sin versión asignada.

## Siguiente bloque
- **Nada comprometido.** Los roadmaps del atleta (AT1–AT14) y de nutrición (NC0–NC14) están terminados. De la Suite de entrenadora solo queda **E7** (respuesta por enlace sin cuenta), que **no se hace sin petición expresa**.
- **Vídeo de lanzamientos:** V1 (recortar, guardar y ver) y V2 (comparar dos) hechos. Fuera, sin autorizar: superponer, líneas y ángulos, compartir, detección automática. `TechnicalAttempt.videoUrl` sigue sin uso.

## Pendientes de la usuaria (no de código)
- Al desplegar v3.16.1: `backup-lifeos.sh --dry-run` si usas su cron (sin clave ya no copia), `age` instalado y `BACKUP_AGE_RECIPIENT` puesto (si no, el siguiente `update.sh` se para) y `sudo bash scripts/ops/doctor.sh --ops`; cifrar o borrar lo que salga.
- Resubir los adjuntos del Gem (`docs/gemini-gem.md`).
- **Abogado:** menores de 14 a 17, menús sin titulación, notas privadas de profesional (art. 15), uso no comercial con cuotas, textos de `/legal/*` y `LICENSE`. Gestoría. Certificado de delitos sexuales si entrena a menores.
- Copias fuera del servidor (`BACKUP_REMOTE`) y clave privada age guardada en dos sitios fuera de él.
- Prueba con lector de pantalla (hasta entonces `/legal/accesibilidad` no se marca «conforme»).
- Comprobar que `AUTH_URL` se abre desde fuera de su red antes de repartir enlaces de fichas.
- Inscribir Atlenza en el Registro de la Propiedad Intelectual.

## Sin probar en el servidor real
- `harden-server.sh` (versión actual), `backup-lifeos.sh` con cron, `audit-server.sh`, `check-backups.sh` y la limpieza de `update.sh` (`prune-after-update.sh --dry-run` primero).
- Respaldo a Gemini con la IA local apagada, DOCX reales de Word, fotos HEIC de móvil y extractos reales de banco.

## Deuda conocida
- `router.refresh()`: 218 usos (O16; por zonas, hecho en Finanzas y Nutrición). Medir antes y después con `scripts/dev/perf.sh`.
- Índices de O14 que faltan: `TrainingCycle(parentId)`, `FinancialTransaction(tripId/subscriptionId)`, `Subscription(accountId)`, `TrainingSession(userId, startedAt)`. Sin lentitud medida: van en la migración que haga falta por otro motivo.
- Ficheros largos, a partir cuando toque trabajar en ellos: `settings/page.tsx`, `finance-forms.tsx`, `training/service.ts`.
- `unpdf` pide Node ≥ 24 y se usa Node 22 (fin de mantenimiento 30/04/2027; plan en `docs/arquitectura.md`).
- `jump-scan.ts` y `jump-detect.ts`: retirados de la pantalla (C1), sin uso; decidir si se hace la detección automática (V1 no los toca).

## Decisiones vigentes
- PWA, sin app Android/iOS. Sin Stripe, sin email (Telegram + push), sin chat, sin conexión bancaria. BEDCA fuera por licencia.
- LEAF-Q: cribado propio (`health/women.ts`). Strava y la salud cifrada fuera de la IA, de la entrenadora y del `.ics`.
- IA permitida sobre fichas, con la local primero y sin salud.
- Una sesión por bloque; cierre de versión con PR. La usuaria fusiona; Claude nunca.
- Toda ruta nueva que lea sesiones de otra persona entra en `strava/privacy.int.test.ts`.

## Trampas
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
