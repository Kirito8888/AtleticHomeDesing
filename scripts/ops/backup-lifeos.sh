#!/usr/bin/env bash
# Copia de seguridad de la BD de Atlenza desde el host: pg_dump dentro del contenedor → gzip → (age) → sha256 → rotación.
# No detiene ni reinicia nada (pg_dump toma una instantánea consistente sin bloquear escrituras).
# Sin contraseñas: pg_dump usa las variables POSTGRES_* del propio contenedor; el host no las ve.
#
# Uso:   bash scripts/ops/backup-lifeos.sh [--dry-run] [--sin-cifrar] [-h|--help]
#   --sin-cifrar          copia EN CLARO a propósito (.sql.gz, modo 600), aunque haya clave. Lleva datos de salud: cífrala o bórrala después.
# Variables opcionales:
#   BACKUP_CONTAINER      contenedor de Postgres (lifeos-db-1)
#   BACKUP_DIR            destino (/var/backups/lifeos; se crea con permisos 700)
#   BACKUP_KEEP_DAYS      días que se conservan (14)
#   BACKUP_AGE_RECIPIENT  clave PÚBLICA age1… con la que se cifra (.sql.gz.age); si no está en el entorno, se lee de ENV_FILE.
#                         OBLIGATORIA: sin ella (o sin el programa `age`) no hay copia, salvo con --sin-cifrar.
#   ENV_FILE              fichero de entorno (.env.production del repositorio); se LEE como texto, nunca se ejecuta
# Códigos de salida: 0 = copia hecha (o simulada); distinto de 0 = fallo, no se rota nada.
set -euo pipefail
umask 077

CONTAINER="${BACKUP_CONTAINER:-lifeos-db-1}"
DIR="${BACKUP_DIR:-/var/backups/lifeos}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env.production}"
RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"
DRY=0; PLAIN=0

log() { printf '[backup %s] %s\n' "$(date -u +%FT%TZ)" "$*"; }
RECORD=0
# Anota la ejecución en BackupRun (la lee «Estado» y check-backups.sh). Mejor esfuerzo: nunca cambia el resultado de la copia.
# shellcheck disable=SC2016  # las variables POSTGRES_* se expanden DENTRO del contenedor, a propósito
record() {
  [ "$RECORD" = 1 ] || return 0
  local detail
  detail="$(printf '%s' "$2" | tr -d "'\\\\" | cut -c1-200)"
  printf "insert into \"BackupRun\" (id, ok, detail) values (md5(random()::text || clock_timestamp()::text), %s, '%s');\n" "$1" "$detail" \
    | docker exec -i "$CONTAINER" sh -c 'exec psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1 || log "AVISO: no se pudo anotar la copia en BackupRun"
}
die() { log "FALLO: $*" >&2; record false "copia del host fallida: $*"; exit 1; }

for a in "$@"; do
  case "$a" in
    -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    --dry-run) DRY=1 ;;
    --sin-cifrar) PLAIN=1 ;;
    *) die "opción desconocida: $a (usa --help)" ;;
  esac
done
case "$KEEP" in ''|*[!0-9]*) die "BACKUP_KEEP_DAYS debe ser un número entero" ;; esac

command -v docker >/dev/null 2>&1 || die "docker no está instalado o no está en el PATH"
command -v sha256sum >/dev/null 2>&1 || die "falta sha256sum"
command -v gzip >/dev/null 2>&1 || die "falta gzip"
[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || true)" = "true" ] \
  || die "el contenedor $CONTAINER no existe o no está en marcha"
# Desde aquí los fallos se anotan en BackupRun (también la falta de clave: así check-backups.sh y «Estado» avisan de un cron que ya no copia).
[ "$DRY" = 1 ] || RECORD=1

# Clave de cifrado: entorno > ENV_FILE. Sin ella no se copia, salvo --sin-cifrar.
if [ "$PLAIN" = 1 ]; then
  RECIPIENT=""
else
  if [ -z "$RECIPIENT" ] && [ -e "$ENV_FILE" ]; then
    [ -r "$ENV_FILE" ] || die "falta BACKUP_AGE_RECIPIENT en el entorno y este usuario no puede leer $ENV_FILE"
    # Última línea que la define, sin comillas, CR ni comentario final (una clave age no lleva espacios).
    RECIPIENT="$(sed -n 's/^BACKUP_AGE_RECIPIENT=//p' "$ENV_FILE" | tail -n 1 | tr -d "\"'\r" | awk '{print $1}')"
  fi
  case "$RECIPIENT" in
    age1*) ;;
    ''|'#'*) die "falta BACKUP_AGE_RECIPIENT (clave pública age1…) en el entorno y en $ENV_FILE: no se hace la copia en claro. Defínela (manual_docker_debian.md § 8) o usa --sin-cifrar si de verdad la quieres sin cifrar" ;;
    *) die "BACKUP_AGE_RECIPIENT debe ser una clave pública age1… (nunca la privada)" ;;
  esac
  command -v age >/dev/null 2>&1 || die "falta el programa age para cifrar la copia (sudo apt-get install -y age)"
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
EXT="sql.gz"
if [ -n "$RECIPIENT" ]; then EXT="sql.gz.age"; fi
OUT="$DIR/lifeos-db-$STAMP.$EXT"

if [ "$DRY" = 1 ]; then
  log "SIMULACIÓN (no se ejecuta pg_dump ni se borra nada)"
  log "contenedor: $CONTAINER · destino: $OUT (+ .sha256)"
  if [ -n "$RECIPIENT" ]; then log "cifrado: age (clave pública dada)"; else log "AVISO: --sin-cifrar, la copia quedaría en claro (modo 600)"; fi
  if [ -d "$DIR" ]; then
    OLD="$(find "$DIR" -maxdepth 1 -type f -name 'lifeos-db-*' -mtime +"$KEEP" 2>/dev/null | wc -l | tr -d ' ')"
    log "se rotarían $OLD fichero(s) con más de $KEEP días (solo tras una copia correcta)"
  else
    log "$DIR no existe todavía: se crearía con permisos 700"
  fi
  exit 0
fi

mkdir -p "$DIR"; chmod 700 "$DIR"
exec 9>"$DIR/.lock"
flock -n 9 || die "ya hay otra copia en curso"

PART="$OUT.partial"
trap 'rm -f "$PART"' EXIT

# shellcheck disable=SC2016  # las variables POSTGRES_* se expanden DENTRO del contenedor, a propósito
# El volcado sale por la salida estándar del contenedor; pipefail hace fallar el conjunto si pg_dump falla.
DUMP=(docker exec -i "$CONTAINER" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner')
if [ -n "$RECIPIENT" ]; then
  "${DUMP[@]}" | gzip -9 | age -r "$RECIPIENT" -o "$PART"
else
  log "AVISO: copia SIN cifrar por --sin-cifrar. Cífrala o bórrala cuando no la necesites"
  "${DUMP[@]}" | gzip -9 > "$PART"
fi
[ -s "$PART" ] || die "la copia salió vacía"
if [ -z "$RECIPIENT" ]; then gzip -t "$PART" || die "el gzip generado está dañado"; fi

mv "$PART" "$OUT"
( cd "$DIR" && sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256" )
chmod 600 "$OUT" "$OUT.sha256"
SIZE="$(wc -c < "$OUT" | tr -d ' ')"
log "ok: $OUT ($SIZE bytes) + .sha256"
record true "copia del host: $SIZE bytes$([ -n "$RECIPIENT" ] && echo ', cifrada' || echo ', SIN cifrar')"

# Rotación: solo tras una copia buena, solo nuestros ficheros y sin tocar la recién creada.
find "$DIR" -maxdepth 1 -type f -name 'lifeos-db-*' -mtime +"$KEEP" ! -name "$(basename "$OUT")*" -print -delete \
  | sed 's/^/[backup] rotada: /'
log "rotación hecha (se conservan $KEEP días)"
