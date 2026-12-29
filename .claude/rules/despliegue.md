---
paths:
  - "Dockerfile*"
  - "docker-compose*"
  - "deploy/**"
  - "scripts/ops/**"
  - "scripts/*.{sh,mjs}"
  - ".github/workflows/**"
  - "src/lib/admin/**"
  - "src/app/**/admin/**"
  - "next.config.*"
---

# Copias, imágenes Docker y panel de administración

- **Copias (v3.10.2):** el servidor usa el servicio `backup` de compose (`db-*.dump.age`, `pg_dump -Fc` + age, sin `.sha256`); `verify-backup.sh` entiende ese formato y el de `backup-lifeos.sh` (`lifeos-db-*.sql.gz[.age]`). Descifrar exige la clave privada age (`BACKUP_AGE_IDENTITY`), que no debe vivir en el servidor; `selftest.sh` va con `</dev/null`.
- **Copia del host siempre cifrada (v3.16.1):** `backup-lifeos.sh` falla sin `BACKUP_AGE_RECIPIENT` (entorno > `ENV_FILE`) o sin `age`, y anota el fallo en `BackupRun`; en claro solo con `--sin-cifrar`. No volver a degradar a copia en claro con un aviso. `doctor.sh --ops` busca volcados en claro (por contenido) y claves privadas age (`check_secretos_en_disco`): solo lee, da la ruta y **nunca imprime la clave**; la solución advierte de comprobar la clave fuera antes de borrarla. `update.sh` hace lo mismo con la copia previa: lo comprueba **lo primero, antes de tocar nada** (mismo `--sin-cifrar`). En `selftest.sh`, una prueba nueva acaba en `&& ok … || bad …`: con solo `&& ok`, un fallo no se nota.
- **Imágenes Docker (v3.15.1):** `PATCH_DAY` (fecha) va en la capa de `apt-get upgrade`/`apk upgrade` de las tres imágenes propias: **no quitarla, o la caché vuelve a publicar una imagen sin parches**. `image.yml` republica cada lunes. La CI escanea web, migraciones y copias. La de migraciones no lleva npm: `deploy/migrate/npm|npx` solo lanzan lo instalado. Un acceso a ficheros con ruta de ejecución lleva `/* turbopackIgnore: true */` en el `path.join`: sin él, Next mete el proyecto entero en la imagen (el build debe terminar con 0 avisos); `scripts/clean-standalone.mjs` (`postbuild`) quita lo que arrastra el arranque.
- **Copias desde el panel (v3.14, sin migración):** `lib/admin/backup-files.ts`, `GET /api/admin/backups[/[file]]` (`requireAdmin`), tarjeta en `/admin`. La web solo **lee** la carpeta (`${BACKUP_DIR}:/backups:ro`; `BACKUP_VIEW_DIR` la cambia en desarrollo) y sirve los `.age` tal cual, por partes y solo con el nombre exacto del servicio: **nunca descifra ni guarda la clave privada**. `backup.sh` escribe en `.part` y renombra; permisos 640 con grupo 1001 (uid de la web). E2E en `e2e:v19`; el permiso real, en el job Docker de la CI.
- **Copias a Google Drive (v3.19, migración `20281001080000_v3_19_features`: `BackupCloudLink`, una fila para todo el servidor).** `lib/admin/backup-drive.ts`: sube los `.age` tal cual (nunca descifra), solo permiso `drive.file`, token de renovación cifrado y en la rotación. **El cliente OAuth se escribe en el panel** (v3.20, `BackupCloudClient`, secreto cifrado y nunca devuelto), no en variables de entorno; con Drive conectado no se cambia de ID. `redirect: "manual"` es obligatorio: el 308 de una subida por partes no es una redirección. **Borra en Drive solo tras una pasada sin fallos, solo nombres de copia caducados y nunca las tres más nuevas**; sin copias locales recientes falla y no borra. El aviso mira la fecha de la copia que hay en Drive (48 h), no la del intento. Todo con `requireAdmin` y el cerrojo `DRIVE_LOCK`. Se prueba contra un Google simulado por HTTP (`backup-drive.int.test.ts`); el real, solo a mano.
- **Vídeos fuera de las copias (v3.16):** `UPLOAD_DIR/<usuaria>/throws/` no entra en ninguna copia: `backup.sh` lo excluye (GNU tar en la imagen, no BusyBox) y **falla si se cuela uno**; `update.sh` y `backup-lifeos.sh` solo vuelcan la BD. Lo prueban `src/lib/admin/backup-videos.test.ts` y el job Docker. Un vídeo sin fichero no es un fallo de integridad (`missingVideos` va aparte) ni de rotación. El proxy inverso necesita 64 MB (`manual_docker_debian.md` § 6).
