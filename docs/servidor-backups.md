# Copias de seguridad en el servidor físico

Scripts en `scripts/ops/` para proteger los datos de la atleta. No paran contenedores, no tocan la app, Docker, SSH ni el cortafuegos.
En el servidor no hace falta el repo: copia `scripts/ops` a una carpeta aparte (ver [servidor-llaves-ssh.md](servidor-llaves-ssh.md), Parte 4, paso 2) y ajusta las rutas; abajo se escriben como en el repo, desde `<RUTA_DEL_DESPLIEGUE>`.

| Script | Para qué |
|---|---|
| `backup-lifeos.sh` | `pg_dump` desde el contenedor `lifeos-db-1` → gzip → age (**obligatorio** salvo `--sin-cifrar`) → `.sha256` → rotación a 14 días; anota la ejecución en `BackupRun` (mejor esfuerzo: nunca cambia el resultado de la copia) |
| `verify-backup.sh` | Comprueba una copia sin tocar la BD activa; con `--restore-test` la restaura en una BD temporal |
| `secure-env-permissions.sh` | Deja los `.env*` en modo 600 (solo informa hasta que se pasa `--apply`) |
| `check-backups.sh` | Solo lectura: avisa si el servicio `backup` no está activo ni hay cron con `backup-lifeos`, o si la última copia buena (tabla `BackupRun`) es más vieja que `BACKUP_MAX_AGE_H` (36 h) o fue fallida. Salida 0 = al día, 1 = aviso. Lo llama `scripts/update.sh` al final, sin fallar ni revertir por su culpa |
| `selftest.sh` | Prueba los anteriores (más `harden-server.sh` y `audit-server.sh`) con programas simulados (no necesita servidor) |

Todos aceptan `--help`; `backup-lifeos.sh`, `verify-backup.sh` y `secure-env-permissions.sh` también `--dry-run` (`check-backups.sh` no escribe nada, no lo necesita). Ninguno lleva contraseñas: `pg_dump` usa las variables `POSTGRES_*` del propio contenedor.

## Relación con el servicio `backup` del compose
`deploy/backup` (perfil `backup`, ver [manual_docker_debian.md § 8](../manual_docker_debian.md#8-operación-diaria)) ya hace copia cifrada diaria con **restauración de prueba**, mensuales y copia remota.
**Sigue siendo la opción recomendada.** Estos scripts son la vía «cron del host»: sirven si el servicio no está levantado o como segunda copia independiente.
Pueden convivir (el servicio corre a las 03:30 de Madrid; el cron de abajo a las 04:00 UTC).

**Google Drive (v3.19 y v3.20):** la app sube cada hora las copias nuevas del servicio `backup`, ya cifradas. No sube las de los scripts de esta página. Se configura en *Administración → Copias de seguridad* ([manual § 8](../manual_docker_debian.md#automáticas-servicio-backup-recomendado)). No se ha probado contra Google real.

## Cifrado (importante)
Un volcado en claro contiene datos de salud. Desde la v3.16.1, `backup-lifeos.sh` **no copia si no puede cifrar**:

- Busca la clave **pública** `age1…` en `BACKUP_AGE_RECIPIENT` del entorno y, si no está, en `.env.production` (`ENV_FILE` si está en otro sitio). La privada se guarda fuera del servidor.
- Sin clave, o sin el programa `age` (`sudo apt-get install -y age`), sale con código ≠ 0, no escribe ninguna copia ni rota las viejas, y anota el fallo en `BackupRun`: lo ves en «Estado del servidor» y en `check-backups.sh`.
- Para copiar en claro a propósito: `bash scripts/ops/backup-lifeos.sh --sin-cifrar`. Sale un `.sql.gz` (600, carpeta 700) aunque haya clave. Bórralo con `shred -u` al terminar; no lo pongas en el cron.

**Si tu cron copiaba sin clave, deja de copiar al actualizar.** Compruébalo antes con `bash scripts/ops/backup-lifeos.sh --dry-run`, que falla por el mismo motivo.

### Qué vigila `doctor.sh`
`sudo bash scripts/ops/doctor.sh --ops` avisa si encuentra, en el repositorio, `BACKUP_DIR`, `/var/backups`, `/root`, `/home/*` y `/tmp` (3 niveles; `DOCTOR_SCAN_DIRS` cambia las carpetas de fuera del repositorio):

- **Volcados de la BD en claro** (`pg_dump -Fc`, `.sql` y `.sql.gz`; mira el contenido, no solo el nombre). También los `pre-update-*.dump` antiguos: desde la v3.16.1 `update.sh` tampoco copia en claro salvo con `--sin-cifrar`. Cífralos y borra el original: `age -r <CLAVE_PÚBLICA> -o F.age F && shred -u F`.
- **Una clave privada age.** Con ella en el servidor, el cifrado no protege. **Antes de borrarla**, comprueba en tu ordenador que la tienes en dos sitios y que abre una copia: sin ella las copias no se recuperan.

Solo lee: no borra ni cifra nada, y nunca imprime la clave. Sin `sudo` la búsqueda es parcial y lo dice. No ve volcados en otras carpetas o más profundos, ni comprimidos con algo que no sea gzip.

## Instalación
```sh
sudo mkdir -p /var/backups/lifeos && sudo chown "$USER": /var/backups/lifeos && chmod 700 /var/backups/lifeos
bash scripts/ops/backup-lifeos.sh --dry-run      # revisa contenedor, destino y qué rotaría
```
El usuario que lo ejecute debe poder usar `docker` (grupo `docker` o root). Variables: `BACKUP_CONTAINER` (`lifeos-db-1`), `BACKUP_DIR` (`/var/backups/lifeos`), `BACKUP_KEEP_DAYS` (14), `BACKUP_AGE_RECIPIENT` (obligatoria), `ENV_FILE` (`.env.production`).

## Programar en crontab (diaria 04:00 UTC)
`crontab -e` del usuario con acceso a Docker:
```cron
CRON_TZ=UTC
0 4 * * * cd <RUTA_DEL_DESPLIEGUE> && bash scripts/ops/backup-lifeos.sh >> /var/backups/lifeos/backup.log 2>&1
```
La clave pública sale de `.env.production`; el usuario del cron debe poder leerlo (si no, pon `BACKUP_AGE_RECIPIENT=age1…` delante de `bash`; es pública).
**No programes `verify-backup.sh` en el cron:** para abrir una copia cifrada tendrías que dejar la clave privada en el servidor. Verifícala a mano (abajo) o usa el servicio `backup`, que prueba cada copia antes de cifrarla.
`check-backups.sh` reconoce el cron si la línea contiene `backup-lifeos` (crontab del usuario o `/etc/cron.d`). Variables: `BACKUP_CONTAINER`, `ENV_FILE` (`.env.production`), `BACKUP_MAX_AGE_H` (36).
`flock` interno evita solapes. Si una copia falla, el script sale con código ≠ 0 y **no rota** nada: revisa el log.

## Copia manual
```sh
bash scripts/ops/backup-lifeos.sh
ls -lh /var/backups/lifeos/
bash scripts/ops/check-backups.sh                 # ¿están funcionando las copias? (solo lee)
# Las dos siguientes, con copias .age, necesitan BACKUP_AGE_IDENTITY=<RUTA_CLAVE_PRIVADA> delante (tráela solo para esto y bórrala)
bash scripts/ops/verify-backup.sh                 # la más reciente: sha256, gzip y contenido (o descifrado y catálogo si es db-*.dump.age)
bash scripts/ops/verify-backup.sh --restore-test  # además la restaura en una BD temporal que se borra sola
```

## Copias del servicio `backup` de compose (`db-*.dump.age`)
Si las copias las hace el servicio `backup` de compose (no el cron), están en `BACKUP_DIR` de `.env.production` (por defecto `<RUTA_DEL_DESPLIEGUE>/backups`), en formato `pg_dump -Fc` cifrado con age y sin `.sha256` (age no descifra un fichero alterado). Sin `BACKUP_DIR`, `verify-backup.sh` lo lee de `.env.production` y si no, busca en `./backups` y en `/var/backups/lifeos`, y coge la copia más reciente de cualquiera de los dos formatos. Los ficheros son de root: hace falta `sudo`.
```sh
sudo BACKUP_AGE_IDENTITY=<RUTA_CLAVE_PRIVADA> bash scripts/ops/verify-backup.sh --restore-test
```
Para descifrar hace falta la **clave privada** age; la pública (`BACKUP_AGE_RECIPIENT`) solo cifra. Guárdala fuera del servidor (gestor de contraseñas y un USB): tráela solo para la comprobación y bórrala después (`shred -u <RUTA_CLAVE_PRIVADA>`). Sin `BACKUP_REMOTE` ni Google Drive, todas las copias viven en el mismo disco que la BD.

## Restauración ante desastre
Una copia que nunca se ha restaurado no es una copia. Ensáyalo con `--restore-test` antes de necesitarlo.

1. **Elige y valida la copia:** `bash scripts/ops/verify-backup.sh /var/backups/lifeos/lifeos-db-AAAAMMDDTHHMMSSZ.sql.gz[.age]`. Si falla, prueba la anterior.
2. **Copia fuera del servidor:** si el disco falló, trae antes la copia de la otra máquina y su `.sha256` (misma carpeta).
3. **Para solo la app** (no la BD): `docker compose --env-file .env.production stop web`.
4. **Red de seguridad:** guarda lo que haya ahora aunque esté roto:
   `docker exec lifeos-db-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | age -r <CLAVE_PÚBLICA> -o /var/backups/lifeos/antes-de-restaurar.dump.age`
5. **Base vacía:**
   ```sh
   docker exec lifeos-db-1 sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
   ```
   (Si la BD tiene extensión `vector`, el volcado ya incluye `CREATE EXTENSION`; el rol de `POSTGRES_USER` es superusuario en la imagen oficial.)
6. **Restaurar** (sin `.age` usa `gzip -dc`; con `.age`: `age -d -i clave-privada.txt FICHERO | gzip -dc`):
   ```sh
   gzip -dc lifeos-db-….sql.gz | docker exec -i lifeos-db-1 sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   ```
7. **Migraciones**, si la copia es de una versión anterior a la desplegada:
   `docker compose --env-file .env.production --profile tools run --rm migrate`
8. **Arranca y comprueba:** `docker compose --env-file .env.production start web`; entra como administradora → *Ajustes → Estado del servidor* (BD OK, última migración correcta) y revisa que están sus últimas sesiones.
9. **Apunta** qué pasó y la hora de la copia usada (se pierde lo posterior a ella).

Los apuntes subidos (volumen `uploads`) **no** van en estos scripts: los cubre el servicio `backup`, **salvo los vídeos de lanzamientos (`throws/`), que no se copian en ningún sitio** ([manual § 8](../manual_docker_debian.md#8-operación-diaria)).

## Simulacro trimestral de restauración
Una copia sin restaurar con regularidad no es una copia (V3-S12). Cada trimestre (primer lunes de enero, abril, julio y octubre) se ensaya la restauración **sin tocar la base real**. Este procedimiento está documentado; la ejecución es tiempo de la usuaria y **no se ha ejecutado** todavía.

1. **Estado de las copias:** `bash scripts/ops/check-backups.sh` (solo lee). Anota cuántas hay y la antigüedad de la última (RPO real: lo que se perdería hoy).
2. **Copia más reciente en una BD temporal:** `bash scripts/ops/verify-backup.sh --restore-test` (sha256, gzip y restauración en una BD que se borra sola). Anota el tiempo total (RTO aproximado).
3. **Copia traída de fuera del servidor:** copia a una carpeta de trabajo (`<RUTA>`) la copia guardada en la otra máquina con su `.sha256` y valídala: `bash scripts/ops/verify-backup.sh <RUTA>/lifeos-db-AAAAMMDDTHHMMSSZ.sql.gz[.age]`. Si va cifrada, comprueba además que tienes a mano la clave privada y que descifra (`age -d -i <RUTA_CLAVE> FICHERO | gzip -dc | head -c 200`).
4. **Contenido:** `--restore-test` solo cuenta tablas. Una vez al año (o si cambió el esquema), restaura además a mano en una BD de prueba con los pasos 5–6 de «Restauración ante desastre» (nunca sobre la real) y comprueba que hay usuarias, sesiones de las últimas semanas y que `_prisma_migrations` llega a `EXPECTED_MIGRATION` de `scripts/ops/doctor.sh`; bórrala al terminar.
5. **Volumen `uploads`:** confirma que la copia del servicio `backup` existe y su fecha (los apuntes no van en estos scripts).
6. **Si algo falla:** no esperes al siguiente trimestre. Prueba la copia anterior, revisa `check-backups.sh` y el cron, repite el simulacro y apunta la causa.
7. **Registro:** añade una fila a la tabla (sin nombres de equipo, IP ni rutas reales).

| Fecha | Copia (AAAAMMDD) | Resultado | Tiempo | Antigüedad | Notas |
|---|---|---|---|---|---|
| _pendiente_ | | | | | |

## Permisos de `.env*`
```sh
bash scripts/ops/secure-env-permissions.sh                 # informe (no cambia nada)
bash scripts/ops/secure-env-permissions.sh --apply         # deja 600
bash scripts/ops/secure-env-permissions.sh --apply <RUTA_DEL_DESPLIEGUE>   # solo una ruta
```
Recorre `/opt/lifeos`, `/srv`, `/etc/lifeos` y `$HOME` (las que existan, o las rutas que indiques), sin seguir enlaces ni salir del sistema de ficheros de cada ruta, sin entrar en `node_modules`, `.git` ni `/var/lib/docker`, y salta `.env.example`. Sale con 1 si algún `chmod` falla.
No lee ni cambia el contenido ni el dueño. **Mira la columna del dueño:** con 600 solo ese usuario podrá leerlo; quien lance `docker compose --env-file` o `scripts/update.sh` debe ser él.

## Límites de lo probado
El simulacro trimestral de arriba está documentado pero no ejecutado.

Probado en el contenedor de desarrollo con un `docker` simulado (`bash scripts/ops/selftest.sh </dev/null`; sin esa redirección se cuelga si hereda un stdin interactivo): sintaxis, `--help`/`--dry-run`, copia, rotación, sha256, detección de corrupción y permisos. **No probado contra el Postgres real ni con cron**: la primera ejecución en el servidor debe hacerse a mano, con `--dry-run` y luego `verify-backup.sh --restore-test`. Tampoco se ha probado en el servidor real `check-backups.sh` ni el registro en `BackupRun`: primera vez, `bash scripts/ops/check-backups.sh` a mano.

Ver también: [servidor-hardening.md](servidor-hardening.md), [servidor-auditoria.md](servidor-auditoria.md), [servidor-llaves-ssh.md](servidor-llaves-ssh.md).
