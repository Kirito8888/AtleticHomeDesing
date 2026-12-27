#!/bin/sh
# Copia cifrada de LifeOS: pg_dump → restauración de prueba → age → rotación.
# Variables: PGHOST PGUSER PGPASSWORD PGDATABASE (conexión), BACKUP_AGE_RECIPIENT
# (clave pública age1…), BACKUP_DIR (/backups), BACKUP_KEEP_DAYS (14),
# UPLOADS_DIR (/uploads, opcional).
# v1.7 · Regla 3-2-1: BACKUP_KEEP_MONTHS (12) conserva la copia del día 1 de cada mes;
# BACKUP_REMOTE (usuario@máquina:/ruta, opcional) envía las copias, ya cifradas, a otra máquina
# por rsync+SSH con la clave montada en /run/secrets/backup_ssh_key (manual § 8).
set -eu
umask 077

: "${BACKUP_AGE_RECIPIENT:?Define BACKUP_AGE_RECIPIENT (clave pública age1..., ver manual § 8)}"
DIR="${BACKUP_DIR:-/backups}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
UPLOADS="${UPLOADS_DIR:-/uploads}"
STAMP="$(date +%F_%H%M)"
CHECK_DB="lifeos_restore_check_$$"
TMP="$(mktemp -d)"

cleanup() {
  rm -rf "$TMP"
  dropdb --if-exists "$CHECK_DB" 2>/dev/null || true
}
trap cleanup EXIT

log() { echo "[backup] $*"; }

mkdir -p "$DIR"
rm -f "$DIR"/*.part # restos de una copia interrumpida
pg_dump -Fc -f "$TMP/db.dump"

# Restauración de prueba en una BD temporal: una copia que no se puede
# restaurar no es una copia. Se comparan tablas y migraciones aplicadas.
createdb "$CHECK_DB"
pg_restore --no-owner --exit-on-error -d "$CHECK_DB" "$TMP/db.dump"
count() { psql -d "$1" -tAc "$2"; }
TABLES_SRC="$(count "$PGDATABASE" "select count(*) from information_schema.tables where table_schema='public'")"
TABLES_CHK="$(count "$CHECK_DB" "select count(*) from information_schema.tables where table_schema='public'")"
MIG_SRC="$(count "$PGDATABASE" 'select count(*) from "_prisma_migrations"')"
MIG_CHK="$(count "$CHECK_DB" 'select count(*) from "_prisma_migrations"')"
USERS_CHK="$(count "$CHECK_DB" 'select count(*) from "User"')"
if [ "$TABLES_SRC" != "$TABLES_CHK" ] || [ "$MIG_SRC" != "$MIG_CHK" ]; then
  log "FALLO: la restauración de prueba no coincide (tablas $TABLES_SRC/$TABLES_CHK, migraciones $MIG_SRC/$MIG_CHK)"
  psql -q -d "$PGDATABASE" -c "insert into \"BackupRun\" (id, ok, detail) values (md5(random()::text || clock_timestamp()::text), false, 'restauración de prueba no coincide')" >/dev/null 2>&1 || true
  exit 1
fi

# Se escribe como .part y se renombra al terminar: nunca se puede descargar ni enviar una copia a medias
age -r "$BACKUP_AGE_RECIPIENT" -o "$DIR/db-$STAMP.dump.age.part" "$TMP/db.dump"
mv "$DIR/db-$STAMP.dump.age.part" "$DIR/db-$STAMP.dump.age"
if [ -d "$UPLOADS" ]; then
  # v3.16 · Los vídeos de lanzamientos (<usuaria>/throws/) no entran en las copias: ocupan hasta 1 GB por persona. El tar de
  # la imagen es el de GNU (el de BusyBox puede no entender --exclude); si aun así se cuela uno, la copia no se da por buena.
  tar cvzf - -C "$UPLOADS" --exclude='./*/throws' . 2>"$TMP/uploads.list" | age -r "$BACKUP_AGE_RECIPIENT" -o "$DIR/uploads-$STAMP.tgz.age.part"
  if [ ! -s "$TMP/uploads.list" ] || grep -q '^\./[^/]*/throws' "$TMP/uploads.list"; then
    rm -f "$DIR/uploads-$STAMP.tgz.age.part"
    log "FALLO: la copia de ficheros está vacía o lleva vídeos"
    psql -q -d "$PGDATABASE" -c "insert into \"BackupRun\" (id, ok, detail) values (md5(random()::text || clock_timestamp()::text), false, 'copia de ficheros con vídeos o vacía')" >/dev/null 2>&1 || true
    exit 1
  fi
  mv "$DIR/uploads-$STAMP.tgz.age.part" "$DIR/uploads-$STAMP.tgz.age"
fi

# Copia mensual (el día 1): se conserva BACKUP_KEEP_MONTHS meses aunque las diarias roten
if [ "$(date +%d)" = "01" ]; then
  cp "$DIR/db-$STAMP.dump.age" "$DIR/month-db-$STAMP.dump.age"
  [ -f "$DIR/uploads-$STAMP.tgz.age" ] && cp "$DIR/uploads-$STAMP.tgz.age" "$DIR/month-uploads-$STAMP.tgz.age"
fi
find "$DIR" -name '*.age' ! -name 'month-*' -type f -mtime +"$KEEP" -delete
find "$DIR" -name 'month-*.age' -type f -mtime +"$(( ${BACKUP_KEEP_MONTHS:-12} * 31 ))" -delete

# v3.14 · Administración → Copias: la web (uid/gid 1001, carpeta montada en solo lectura) puede leer los ficheros, que van cifrados.
# El resto de usuarios del servidor sigue sin poder; de la carpeta solo ven los nombres (fechas).
WEB_GID="${BACKUP_WEB_GID:-1001}"
chmod o+rx "$DIR" 2>/dev/null || true
for f in "$DIR"/*.age; do
  [ -f "$f" ] && chgrp "$WEB_GID" "$f" 2>/dev/null && chmod 640 "$f" 2>/dev/null || true
done

# Fuera de este servidor (las copias ya van cifradas con age: la otra máquina no puede leerlas)
REMOTE_NOTE=""
if [ -n "${BACKUP_REMOTE:-}" ]; then
  KEY="${BACKUP_SSH_KEY:-/run/secrets/backup_ssh_key}"
  if rsync -a --delete -e "ssh -i $KEY -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/backups/.known_hosts -o BatchMode=yes" "$DIR"/*.age "$BACKUP_REMOTE"/; then
    REMOTE_NOTE=", copiadas fuera"
  else
    REMOTE_NOTE=", FALLO al copiar fuera"
    log "AVISO: no se pudieron enviar las copias a $BACKUP_REMOTE"
  fi
fi
log "ok $STAMP: $TABLES_CHK tablas, $USERS_CHK usuarios, restauración verificada; copias en $DIR (se conservan $KEEP días)$REMOTE_NOTE"
# Para «Estado del servidor» en Ajustes (la web no ve la carpeta de copias). Si la
# tabla aún no existe (BD sin migrar a v1.5), no pasa nada.
psql -q -d "$PGDATABASE" -c "insert into \"BackupRun\" (id, ok, detail) values (md5(random()::text || clock_timestamp()::text), true, '$STAMP: $TABLES_CHK tablas, $USERS_CHK usuarios, restauración verificada$REMOTE_NOTE')" >/dev/null 2>&1 || true
