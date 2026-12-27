#!/usr/bin/env bash
# Actualiza Atlenza en el servidor con copia previa y vuelta atrás automática.
#
#   ./scripts/update.sh              # rama main
#   BRANCH=otra ./scripts/update.sh
#   ./scripts/update.sh --no-pull    # reconstruye el código actual (sin git pull)
#   ./scripts/update.sh --sin-cifrar # copia previa EN CLARO a propósito (urgencias): cífrala o bórrala después
#
# La copia previa va cifrada con age: sin BACKUP_AGE_RECIPIENT (entorno o ENV_FILE) o sin el programa `age`
# se para antes de tocar nada, salvo con --sin-cifrar.
#
# Imagen de CI (workflow «Imagen»): define en el ENV_FILE
#   WEB_IMAGE_REPO=ghcr.io/USUARIO/REPO   (minúsculas; la de migraciones es <REPO>-migrate)
# y el paquete debe ser público (la imagen no lleva secretos) o hacer `docker login ghcr.io` antes.
# Con --no-pull o sin esa variable, o si la imagen del commit aún no está publicada, se
# construye en local: UPDATE_BUILD_TIMEOUT (s, def. 1800) corta el build y UPDATE_MIN_FREE_MB
# (def. 1500) exige memoria libre; UPDATE_FORCE_BUILD=1 se salta la comprobación de memoria.
#
# Pasos: copia de la BD → etiqueta la imagen actual como :previous → git pull →
# descarga la imagen ya compilada en CI (GHCR; si no está, la construye en local con timeout)
# con la web vieja en marcha → migraciones → cambia la web
# (limpiando contenedores sobrantes) → espera al healthcheck. Si no queda "healthy",
# vuelve al commit y a la imagen anteriores. Las migraciones son aditivas, así
# que la versión anterior funciona con la BD ya migrada.
#
# Limpieza (solo tras una actualización correcta; scripts/ops/prune-after-update.sh): quita las etiquetas de imagen de CI
# de commits viejos, las imágenes de Atlenza que ya no usa nadie y las copias pre-update antiguas (se conservan las
# UPDATE_KEEP_BACKUPS últimas, 2 por defecto). No hace `docker image prune` global: no toca imágenes de otros proyectos.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="${ENV_FILE:-.env.production}"
BRANCH="${BRANCH:-main}"
HEALTH_TIMEOUT="${UPDATE_HEALTH_TIMEOUT:-180}"
# Carpeta propia: ./backups la escribe como root el servicio "backup".
BACKUP_DIR="${UPDATE_BACKUP_DIR:-./backups-pre-update}"
BUILD_TIMEOUT="${UPDATE_BUILD_TIMEOUT:-1800}"
MIN_FREE_MB="${UPDATE_MIN_FREE_MB:-1500}"
PULL=1; PLAIN=0

dc() { docker compose --env-file "$ENV_FILE" "$@"; }
log() { printf '\033[1m[update]\033[0m %s\n' "$*"; }
die() { printf '\033[31m[update] %s\033[0m\n' "$*" >&2; exit 1; }
envval() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' || true; }

for a in "$@"; do
  case "$a" in
    --no-pull) PULL=0 ;;
    --sin-cifrar) PLAIN=1 ;;
    *) die "Opción desconocida: $a (admite --no-pull y --sin-cifrar)" ;;
  esac
done

[ -f "$ENV_FILE" ] || die "No existe $ENV_FILE"
[ -r "$ENV_FILE" ] || die "Este usuario no puede leer $ENV_FILE"

# Cifrado de la copia previa: se comprueba lo primero, antes de copiar, descargar o parar nada.
RECIPIENT=""
if [ "$PLAIN" = 0 ]; then
  # Sin comillas, CR ni comentario final (una clave age no lleva espacios).
  RECIPIENT="$(printf '%s' "${BACKUP_AGE_RECIPIENT:-$(envval BACKUP_AGE_RECIPIENT)}" | tr -d "\"'\r" | awk '{print $1}')"
  case "$RECIPIENT" in
    age1*) ;;
    ''|'#'*) die "Falta BACKUP_AGE_RECIPIENT (clave pública age1…) en $ENV_FILE: no hago la copia previa en claro. No se ha cambiado nada. Defínela (manual_docker_debian.md § 8) o, si es urgente, repite con --sin-cifrar" ;;
    *) die "BACKUP_AGE_RECIPIENT debe ser una clave pública age1… (nunca la privada). No se ha cambiado nada" ;;
  esac
  command -v age >/dev/null 2>&1 || die "Falta el programa age para cifrar la copia previa (sudo apt-get install -y age). No se ha cambiado nada. Si es urgente, repite con --sin-cifrar"
fi
if [ "$PULL" = 1 ] && [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  die "Hay cambios locales en ficheros del repositorio (git status). Guárdalos o descártalos antes de actualizar."
fi

# Memoria disponible (MB); vacío si no se puede leer.
free_mb() { awk '/^MemAvailable:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || true; }

# Descarga de GHCR las imágenes del commit actual y las deja como lifeos-web/lifeos-migrate:latest.
# Devuelve 1 (sin tocar nada) si no hay repositorio configurado o la imagen aún no existe.
pull_images() {
  local repo sha
  repo="${WEB_IMAGE_REPO:-$(envval WEB_IMAGE_REPO)}"
  [ -n "$repo" ] || return 1
  sha="$(git rev-parse HEAD)"
  log "Descargando la imagen compilada en CI ($repo:sha-${sha:0:12})…"
  timeout 600 docker pull "$repo:sha-$sha" && timeout 600 docker pull "$repo-migrate:sha-$sha" || return 1
  docker image tag "$repo:sha-$sha" lifeos-web:latest
  docker image tag "$repo-migrate:sha-$sha" lifeos-migrate:latest
}

# Espera a que el contenedor web esté "healthy" (healthcheck de docker-compose.yml).
wait_healthy() {
  local svc="${1:-web}" id status waited=0
  while [ "$waited" -lt "$HEALTH_TIMEOUT" ]; do
    id="$(dc ps -q "$svc")"
    status="$( [ -n "$id" ] && docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo starting)"
    [ "$svc" = web ] && [ "${LIFEOS_SIMULATE_UNHEALTHY:-0}" = 1 ] && status=unhealthy # solo para probar la vuelta atrás
    case "$status" in
      healthy) return 0 ;;
      unhealthy) return 1 ;;
    esac
    sleep 5
    waited=$((waited + 5))
  done
  return 1
}

# Contenedores del servicio web que no son el canónico (<proyecto>-web-1): restos de una
# recreación interrumpida (p. ej. «1a2b3c_lifeos-web-1»). Hacen fallar `up` con «Conflict».
clean_web() {
  local project canonical id name
  project="$(docker compose --env-file "$ENV_FILE" config --format json 2>/dev/null | sed -n 's/^ *"name": *"\([^"]*\)".*/\1/p' | head -1)"
  project="${project:-${COMPOSE_PROJECT_NAME:-lifeos}}"
  canonical="${project}-web-1"
  for id in $(docker ps -aq --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=web"); do
    name="$(docker inspect -f '{{.Name}}' "$id" | sed 's#^/##')"
    if [ "$name" != "$canonical" ]; then
      log "Quito un contenedor web sobrante: $name"
      docker rm -f "$id" >/dev/null || true
    fi
  done
}

# Arranca la web con la imagen ya construida. Si choca el nombre, limpia y reintenta una vez.
up_web() {
  clean_web
  if ! dc up -d --no-build --force-recreate web; then
    log "El arranque falló; limpio contenedores web y lo reintento una vez…"
    dc rm -sf web >/dev/null 2>&1 || true
    clean_web
    dc up -d --no-build --force-recreate web
  fi
}

PREV_COMMIT="$(git rev-parse HEAD)"
STAMP="$(date +%F_%H%M)"

# 1. Copia de la BD (cifrada; en claro solo con --sin-cifrar)
mkdir -p "$BACKUP_DIR"
PGUSER_="$(envval POSTGRES_USER)"; PGDB_="$(envval POSTGRES_DB)"
if [ "$PLAIN" = 0 ]; then
  OUT="$BACKUP_DIR/pre-update-$STAMP.dump.age"
  dc exec -T db pg_dump -U "${PGUSER_:-lifeos}" -d "${PGDB_:-lifeos}" -Fc | age -r "$RECIPIENT" > "$OUT"
else
  OUT="$BACKUP_DIR/pre-update-$STAMP.dump"
  (umask 077; dc exec -T db pg_dump -U "${PGUSER_:-lifeos}" -d "${PGDB_:-lifeos}" -Fc > "$OUT")
  log "AVISO: copia SIN cifrar por --sin-cifrar. Bórrala cuando ya no la necesites: shred -u $OUT"
fi
[ -s "$OUT" ] || die "La copia previa está vacía: no continúo"
log "Copia previa: $OUT"

# 2. Imagen actual → :previous (antes se anotan las imágenes de Atlenza que quedarán sin uso, para la limpieza final)
OLD_IMAGE_IDS=""
for ref in lifeos-web:previous lifeos-migrate:latest; do
  old_id="$(docker image inspect -f '{{.Id}}' "$ref" 2>/dev/null || true)"
  if [ -n "$old_id" ]; then OLD_IMAGE_IDS="$OLD_IMAGE_IDS $old_id"; fi
done
if docker image inspect lifeos-web:latest >/dev/null 2>&1; then
  docker image tag lifeos-web:latest lifeos-web:previous
  HAVE_PREVIOUS=1
else
  HAVE_PREVIOUS=0
fi

# 3. Código nuevo
if [ "$PULL" = 1 ]; then
  git fetch origin "$BRANCH"
  git checkout "$BRANCH"
  git pull --ff-only origin "$BRANCH"
fi
log "Versión: $(git log --oneline -1)"

rollback() {
  log "Volviendo a la versión anterior ($PREV_COMMIT)…"
  [ "$PULL" = 1 ] && git checkout -q "$PREV_COMMIT"
  if [ "$HAVE_PREVIOUS" = 1 ]; then
    docker image tag lifeos-web:previous lifeos-web:latest
    up_web || true
    if LIFEOS_SIMULATE_UNHEALTHY=0 wait_healthy; then
      log "Vuelta atrás completada: la versión anterior está en marcha."
    else
      log "La versión anterior tampoco arranca: revisa 'dc logs web'. Copia previa: $OUT"
    fi
  fi
  die "Actualización fallida. Revisa: docker compose --env-file $ENV_FILE logs --tail=100 web"
}

# 4. Imagen nueva ANTES de tocar nada: mientras se construye (varios minutos) la web
#    actual sigue sirviendo, y si el build falla no se ha parado nada.
# v1.8 · el commit queda dentro de la imagen (Estado del servidor avisa si hay uno más nuevo)
GIT_SHA="$(git rev-parse HEAD 2>/dev/null || echo "")"
export GIT_SHA
# Si algo se compila aquí (también el servicio de copias), que traiga los parches del día y no la capa en caché
PATCH_DAY="$(date +%F)"
export PATCH_DAY
LOCAL_BUILD=0
if [ "$PULL" = 1 ] && pull_images; then
  log "Imagen descargada: no se compila nada en el servidor."
else
  LOCAL_BUILD=1
  [ "$PULL" = 1 ] && log "Sin imagen publicada para este commit: construyo en local."
  FREE="$(free_mb)"
  if [ "${UPDATE_FORCE_BUILD:-0}" != 1 ] && [ -n "$FREE" ] && [ "$FREE" -lt "$MIN_FREE_MB" ]; then
    [ "$PULL" = 1 ] && git checkout -q "$PREV_COMMIT"
    die "Memoria libre ${FREE} MB < ${MIN_FREE_MB} MB: no compilo (nada cambiado). Libera memoria, usa la imagen de CI o UPDATE_FORCE_BUILD=1."
  fi
  log "Construyendo la imagen nueva (la web actual sigue funcionando; máx. ${BUILD_TIMEOUT}s)…"
  if ! timeout "$BUILD_TIMEOUT" docker compose --env-file "$ENV_FILE" build web; then
    [ "$PULL" = 1 ] && git checkout -q "$PREV_COMMIT"
    die "El build falló o superó ${BUILD_TIMEOUT}s: no se ha cambiado nada (la versión anterior sigue en marcha)."
  fi
fi

# 4b. Base de datos: si cambió su configuración (imagen fijada, memoria, ajustes de Postgres), Compose
#     la recrea con los mismos datos (volumen); si no cambió, no la toca. Si no vuelve sana, se
#     restaura la configuración anterior antes de seguir.
log "Aplicando la configuración de la base de datos (si cambió, se reinicia unos segundos)…"
if ! { dc up -d --no-build db && wait_healthy db; }; then
  [ "$PULL" = 1 ] && git checkout -q "$PREV_COMMIT"
  dc up -d --no-build db || true
  wait_healthy db || true
  die "La base de datos no arrancó con la configuración nueva: se ha vuelto a la anterior (revisa 'dc logs db')."
fi

# 5. Migraciones (aditivas) y 6. web nueva (solo se para la vieja aquí, unos segundos)
if [ "$LOCAL_BUILD" = 1 ]; then
  timeout "$BUILD_TIMEOUT" docker compose --env-file "$ENV_FILE" --profile tools build migrate || rollback
fi
dc --profile tools run --rm migrate || rollback
up_web || rollback

# 7. Healthcheck
log "Esperando al healthcheck (máx. ${HEALTH_TIMEOUT}s)…"
wait_healthy || rollback

# 8. Copias: si el servicio de copias está en marcha, se reconstruye con la versión nueva
if dc --profile backup ps --services --status running 2>/dev/null | grep -qx backup; then
  log "Actualizando el servicio de copias…"
  dc --profile backup up -d --build backup || log "Aviso: no se pudo actualizar el servicio de copias (la web ya está actualizada)."
fi

# 9. Aviso (solo informa; nunca revierte ni falla): ¿las copias de seguridad funcionan?
if ! bash scripts/ops/check-backups.sh; then
  log "Aviso: las copias de seguridad no están al día (detalle arriba). La actualización ya está hecha."
fi

# 10. Limpieza (solo lo de Atlenza; nunca revierte ni falla)
KEEP_SHAS="$(git rev-parse HEAD) $PREV_COMMIT" OLD_IMAGE_IDS="$OLD_IMAGE_IDS" UPDATE_BACKUP_DIR="$BACKUP_DIR" ENV_FILE="$ENV_FILE" \
  bash scripts/ops/prune-after-update.sh || log "Aviso: no se pudo completar la limpieza de imágenes y copias viejas (la actualización ya está hecha)."

log "Actualizado correctamente a $(git log --oneline -1)"
