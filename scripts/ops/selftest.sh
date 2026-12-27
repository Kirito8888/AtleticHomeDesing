#!/usr/bin/env bash
# Prueba de los scripts de scripts/ops con un `docker` SIMULADO: no necesita Docker, ni Postgres, ni toca nada fuera de un directorio temporal.
# Uso: bash scripts/ops/selftest.sh   (código 0 = todo bien)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
FAKEPW="s3cr3t-NO-DEBE-SALIR"
mkdir -p "$T/bin"
cat > "$T/bin/docker" <<STUB
#!/usr/bin/env bash
# docker simulado
case "\$1" in
  inspect) echo true ;;
  exec)
    last="\${*: -1}"
    case " \$* " in *" pg_restore -l "*) cat >/dev/null; printf '1; 1259 1 TABLE public _prisma_migrations lifeos\\n2; 1259 2 TABLE public User lifeos\\n'; exit 0 ;; esac
    case "\$last" in
      *pg_restore*) cat >/dev/null ;;
      *psql*) cat >> "\${FAKE_PSQL_IN:-/dev/null}"; [ -z "\${FAKE_PSQL_FAIL:-}" ] || exit 1; printf '%s' "\${FAKE_PSQL_OUT:-}" ;;
      *pg_dump*) printf -- '--\n-- PostgreSQL database dump\n--\nCREATE TABLE public._prisma_migrations (id text);\nCREATE TABLE public."User" (id text);\n-- PostgreSQL database dump complete\n' ;;
      *POSTGRES_DB\"\ *|*printf*) printf lifeos ;;
      *count*) echo 2 ;;
      *) case " $* " in *" -i "*) cat >/dev/null ;; esac ;;
    esac ;;
esac
# la contraseña ficticia solo existe aquí dentro, jamás se imprime
: "$FAKEPW"
STUB
chmod +x "$T/bin/docker"
export PATH="$T/bin:$PATH"
export BACKUP_DIR="$T/backups"
# age SIMULADO: cifrar (-r CLAVE [-o F]) antepone FAKEAGE; «descifra» (-d -i ID F) si el fichero empieza por FAKEAGE y la identidad dice OK
cat > "$T/bin/age" <<'STUB'
#!/usr/bin/env bash
if [ "$1" = -r ]; then
  if [ $# = 2 ]; then echo FAKEAGE; cat; exit 0; fi
  [ "$3" = -o ] || exit 2
  { echo FAKEAGE; cat; } > "$4"; exit 0
fi
[ "$1" = -d ] || exit 2
id="$3"; f="$4"
grep -qx OK "$id" || exit 1
[ "$(head -n 1 "$f")" = FAKEAGE ] || exit 1
tail -n +2 "$f"
STUB
chmod +x "$T/bin/age"
# Sin depender del entorno ni del .env.production de quien lanza la prueba
unset BACKUP_AGE_RECIPIENT; NOENV="$T/no-existe.env"
ok() { printf 'OK   %s\n' "$1"; }
bad() { printf 'FALLA %s\n' "$1" >&2; exit 1; }
OUTALL="$T/out.txt"; : > "$OUTALL"

for s in backup-lifeos verify-backup secure-env-permissions; do
  bash -n "$HERE/$s.sh" && bash "$HERE/$s.sh" --help >>"$OUTALL" 2>&1 && ok "$s: sintaxis y --help"
done

# ── v3.16.1 · sin clave pública no hay copia (salvo --sin-cifrar) ──
BK="$HERE/backup-lifeos.sh"; PUB="age1claveficticiadeprueba"
export FAKE_PSQL_IN="$T/bk-in.txt"; : > "$FAKE_PSQL_IN"
if ENV_FILE="$NOENV" bash "$BK" --dry-run >"$T/b0.txt" 2>&1; then bad "backup --dry-run aceptó no tener clave"; else ok "backup --dry-run sin clave → falla"; fi
[ ! -s "$FAKE_PSQL_IN" ] || bad "el dry-run fallido anotó en BackupRun"
if ENV_FILE="$NOENV" bash "$BK" >"$T/b1.txt" 2>&1; then bad "backup sin BACKUP_AGE_RECIPIENT copió igual"; fi
grep -q 'falta BACKUP_AGE_RECIPIENT' "$T/b1.txt" && grep -q -- '--sin-cifrar' "$T/b1.txt" && [ ! -e "$BACKUP_DIR" ] && ok "backup sin clave → falla, explica la salida y no escribe nada" || bad "backup sin clave → falla, explica la salida y no escribe nada"
grep -q 'insert into "BackupRun"' "$FAKE_PSQL_IN" && grep -q ' false, ' "$FAKE_PSQL_IN" && ok "backup sin clave: el fallo queda anotado en BackupRun" || bad "backup sin clave: el fallo queda anotado en BackupRun"
unset FAKE_PSQL_IN
printf 'BACKUP_AGE_RECIPIENT=   # sin rellenar\n' > "$T/vacia.env"
if ENV_FILE="$T/vacia.env" bash "$BK" >"$T/b2.txt" 2>&1; then bad "backup aceptó la clave vacía de ENV_FILE"; else grep -q 'falta BACKUP_AGE_RECIPIENT' "$T/b2.txt" && ok "backup con la clave vacía en .env.production → falla" || bad "backup con la clave vacía en .env.production → falla"; fi
printf 'BACKUP_AGE_RECIPIENT=AGE-SECRET-KEY-NO-DEBE-SALIR\n' > "$T/privada.env"
if ENV_FILE="$T/privada.env" bash "$BK" >"$T/b3.txt" 2>&1; then bad "backup aceptó una clave privada"; else grep -q 'nunca la privada' "$T/b3.txt" && ! grep -q 'NO-DEBE-SALIR' "$T/b3.txt" && ok "backup con la clave privada → falla sin imprimirla" || bad "backup con la clave privada → falla sin imprimirla"; fi
mkdir -p "$T/sinage"; for c in bash dirname date sha256sum gzip sed tail tr awk cut cat; do ln -s "$(command -v "$c")" "$T/sinage/$c"; done; ln -s "$T/bin/docker" "$T/sinage/docker"
if BACKUP_AGE_RECIPIENT="$PUB" PATH="$T/sinage" bash "$BK" >"$T/b4.txt" 2>&1; then bad "backup sin age copió igual"; else grep -q 'falta el programa age' "$T/b4.txt" && ok "backup con clave pero sin age → falla" || bad "backup con clave pero sin age → falla"; fi
[ ! -e "$BACKUP_DIR" ] || bad "una copia rechazada creó el destino"
# la clave sale de .env.production (comillas, CR y comentario incluidos) y el entorno manda sobre el fichero
printf 'BACKUP_AGE_RECIPIENT="%s"  # pública\r\n' "$PUB" > "$T/clave.env"
BACKUP_DIR="$T/cifradas" ENV_FILE="$T/clave.env" bash "$BK" >>"$OUTALL" 2>&1
ENC="$(ls "$T"/cifradas/lifeos-db-2*)"; ENC="${ENC%%$'\n'*}"
case "$ENC" in *.sql.gz.age) [ "$(head -n 1 "$ENC")" = FAKEAGE ] && [ -f "$ENC.sha256" ] && [ "$(stat -c %a "$ENC")" = 600 ] && ok "backup con la clave de .env.production → cifrada (.age, 600, sha256)" || bad "backup con la clave de .env.production → cifrada (.age, 600, sha256)" ;; *) bad "la copia no salió cifrada: $ENC" ;; esac
BACKUP_AGE_RECIPIENT="$PUB" ENV_FILE="$T/privada.env" bash "$BK" --dry-run >"$T/b5.txt" 2>&1 && grep -q 'cifrado: age' "$T/b5.txt" && ok "backup: la clave del entorno manda sobre .env.production" || bad "backup: la clave del entorno manda sobre .env.production"
ENV_FILE="$T/clave.env" bash "$BK" --dry-run --sin-cifrar >"$T/b6.txt" 2>&1 && grep -q 'quedaría en claro' "$T/b6.txt" && ok "backup --dry-run --sin-cifrar lo avisa" || bad "backup --dry-run --sin-cifrar lo avisa"
[ ! -e "$BACKUP_DIR" ] || bad "el dry-run creó el destino"
# De aquí en adelante, copias en claro a propósito: se comprueba gzip, sha256 y contenido

# copia vieja que debe rotar y una reciente que debe quedar
mkdir -p "$BACKUP_DIR"; : > "$BACKUP_DIR/lifeos-db-VIEJA.sql.gz"; touch -d '20 days ago' "$BACKUP_DIR/lifeos-db-VIEJA.sql.gz"
ENV_FILE="$NOENV" bash "$BK" --sin-cifrar >"$T/b7.txt" 2>&1 && grep -q 'copia SIN cifrar' "$T/b7.txt" && ok "backup --sin-cifrar (exit 0, con aviso)"
NEW="$(ls "$BACKUP_DIR"/lifeos-db-2*.sql.gz)"
[ -f "$NEW.sha256" ] && ( cd "$BACKUP_DIR" && sha256sum -c --status "$(basename "$NEW").sha256" ) && ok "sha256 válido"
[ "$(stat -c %a "$NEW")" = 600 ] && [ "$(stat -c %a "$BACKUP_DIR")" = 700 ] && ok "permisos 600/700"
[ ! -e "$BACKUP_DIR/lifeos-db-VIEJA.sql.gz" ] && ok "rotación borra >14 días"

bash "$HERE/verify-backup.sh" "$NEW" >>"$OUTALL" 2>&1 && ok "verify (copia buena)"
bash "$HERE/verify-backup.sh" --restore-test >>"$OUTALL" 2>&1 && ok "verify --restore-test (docker simulado)"
bash "$HERE/verify-backup.sh" --dry-run >>"$OUTALL" 2>&1 && ok "verify --dry-run"
printf 'X' >> "$NEW"
if bash "$HERE/verify-backup.sh" "$NEW" >>"$OUTALL" 2>&1; then bad "verify aceptó una copia corrupta"; else ok "verify rechaza copia corrupta"; fi

# ── v3.10.2 · formato del servicio de compose: db-*.dump.age (pg_dump -Fc + age), sin .sha256, con el age simulado ──
CD="$T/compose-backups"; mkdir -p "$CD"
printf 'FAKEAGE\nPGDMP-sintetico\n' > "$CD/db-2026-12-20_0330.dump.age"; touch -d '1 day ago' "$CD/db-2026-12-20_0330.dump.age"
printf 'FAKEAGE\nPGDMP-sintetico\n' > "$CD/db-2026-12-21_0330.dump.age"
printf 'OK\n' > "$T/id.txt"; printf 'MALA\n' > "$T/id-mala.txt"
if BACKUP_DIR="$CD" bash "$HERE/verify-backup.sh" >>"$OUTALL" 2>&1; then bad "verify .dump.age sin clave privada"; else ok "verify .dump.age sin BACKUP_AGE_IDENTITY → falla y lo explica"; fi
BACKUP_DIR="$CD" BACKUP_AGE_IDENTITY="$T/id.txt" bash "$HERE/verify-backup.sh" >"$T/vc.txt" 2>&1 && grep -q 'db-2026-12-21_0330.dump.age' "$T/vc.txt" && ok "verify .dump.age: la más reciente, descifra y lee el catálogo"
BACKUP_DIR="$CD" BACKUP_AGE_IDENTITY="$T/id.txt" bash "$HERE/verify-backup.sh" --restore-test >>"$OUTALL" 2>&1 && ok "verify .dump.age --restore-test (docker simulado)"
if BACKUP_DIR="$CD" BACKUP_AGE_IDENTITY="$T/id-mala.txt" bash "$HERE/verify-backup.sh" >>"$OUTALL" 2>&1; then bad "verify .dump.age aceptó otra clave"; else ok "verify .dump.age rechaza otra clave"; fi
printf 'FAKEAGE\nNO-ES-UN-VOLCADO\n' > "$CD/db-2026-12-22_0330.dump.age"
if BACKUP_DIR="$CD" BACKUP_AGE_IDENTITY="$T/id.txt" bash "$HERE/verify-backup.sh" >>"$OUTALL" 2>&1; then bad "verify .dump.age aceptó algo que no es pg_dump -Fc"; else ok "verify .dump.age rechaza lo que no es pg_dump -Fc"; fi
rm "$CD/db-2026-12-22_0330.dump.age"
# sin BACKUP_DIR: lo lee de ENV_FILE (ruta relativa a la raíz del repo, con comillas)
printf 'BACKUP_DIR="%s"\n' "$CD" > "$T/env.prod"
( unset BACKUP_DIR; ENV_FILE="$T/env.prod" BACKUP_AGE_IDENTITY="$T/id.txt" bash "$HERE/verify-backup.sh" ) >"$T/ve.txt" 2>&1 && grep -q "$CD/db-2026-12-21" "$T/ve.txt" && ok "verify sin BACKUP_DIR usa el de .env.production"
( unset BACKUP_DIR; ENV_FILE="$T/env.prod" bash "$HERE/verify-backup.sh" --dry-run ) >"$T/vd.txt" 2>&1 && grep -q 'formato: custom' "$T/vd.txt" && ok "verify --dry-run indica el formato"

mkdir -p "$T/srv/app/node_modules/x" "$T/srv/app"
printf 'A=1\n' > "$T/srv/app/.env.production"; printf 'B=2\n' > "$T/srv/app/.env.local"; printf 'C=3\n' > "$T/srv/app/.env.example"
printf 'D=4\n' > "$T/srv/app/node_modules/x/.env"
chmod 644 "$T/srv/app/.env.production" "$T/srv/app/.env.example" "$T/srv/app/node_modules/x/.env"; chmod 600 "$T/srv/app/.env.local"
bash "$HERE/secure-env-permissions.sh" "$T/srv" >>"$OUTALL" 2>&1
[ "$(stat -c %a "$T/srv/app/.env.production")" = 644 ] && ok "secure-env en seco no cambia nada"
bash "$HERE/secure-env-permissions.sh" --apply "$T/srv" >>"$OUTALL" 2>&1
[ "$(stat -c %a "$T/srv/app/.env.production")" = 600 ] && [ "$(stat -c %a "$T/srv/app/.env.example")" = 644 ] \
  && [ "$(stat -c %a "$T/srv/app/node_modules/x/.env")" = 644 ] && ok "--apply: 600, respeta .env.example y node_modules"
[ "$(cat "$T/srv/app/.env.production")" = "A=1" ] && ok "contenido intacto"

# ── harden-server.sh con sshd/systemctl/apt-get/tailscale/docker/ss SIMULADOS y raíz temporal ──
H="$HERE/harden-server.sh"; HB="$T/hbin"; mkdir -p "$HB"
bash -n "$H" && bash "$H" --help >>"$OUTALL" 2>&1 && ok "harden-server: sintaxis y --help"
cat > "$HB/sshd" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  -t) [ -z "${SSHD_FAIL:-}" ] ;;
  -T) echo "passwordauthentication ${SSHD_PW:-no}"; echo "kbdinteractiveauthentication no" ;;
esac
STUB
for c in systemctl apt-get unattended-upgrade; do printf '#!/usr/bin/env bash\necho "%s $*" >> "$HLOG"\n' "$c" > "$HB/$c"; done
printf '#!/usr/bin/env bash\n[ "$1" = ip ] && echo 100.64.0.5\n' > "$HB/tailscale"
cat > "$HB/ss" <<'STUB'
#!/usr/bin/env bash
cat <<'X'
Netid State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
tcp   LISTEN 0 128  0.0.0.0:22        0.0.0.0:*
tcp   LISTEN 0 4096 0.0.0.0:443       0.0.0.0:*
tcp   LISTEN 0 4096 0.0.0.0:81        0.0.0.0:*
tcp   LISTEN 0 4096 127.0.0.1:9443    0.0.0.0:*
X
STUB
cat > "$HB/docker" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  ps*) echo 'nginx-proxy-manager|jc21/nginx-proxy-manager:latest|0.0.0.0:81->81/tcp'
       echo 'portainer|portainer/portainer-ce:lts|0.0.0.0:9443->9443/tcp' ;;
  *compose.project.working_dir*) case "$*" in *nginx-proxy-manager) echo "${NPM_COMPOSE_DIR:-}" ;; esac ;;
  *Config.Image*) case "$*" in *portainer) echo portainer/portainer-ce:lts ;; *) echo jc21/nginx-proxy-manager:latest ;; esac ;;
  *Destination*) case "$*" in *'"/data"'*) echo /srv/datos ;; *letsencrypt*) echo /srv/le ;; esac ;;
  *Networks*) echo "bridge red_atlenza " ;;
esac
STUB
chmod +x "$HB"/*
export HLOG="$T/hlog"; : > "$HLOG"
HR="$T/hroot"; HH="$T/hhome"; mkdir -p "$HR/etc/ssh/sshd_config.d" "$HR/etc/apt/apt.conf.d" "$HH/.ssh"
chmod 755 "$HH"; chmod 700 "$HH/.ssh"
printf 'Include /etc/ssh/sshd_config.d/*.conf\n' > "$HR/etc/ssh/sshd_config"
printf 'ID=debian\nVERSION_CODENAME=trixie\n' > "$HR/etc/os-release"
HEXEC=(env PATH="$HB:$PATH" HARDEN_ROOT="$HR" HARDEN_HOME="$HH")
OUTD="$T/hout"; CONF="$HR/etc/ssh/sshd_config.d/99-hardening.conf"

"${HEXEC[@]}" bash "$H" --dry-run --out "$OUTD" >>"$OUTALL" 2>&1 && ok "harden --dry-run (sin llaves): exit 0"
"${HEXEC[@]}" bash "$H" --out "$OUTD" >>"$OUTALL" 2>&1 && ok "harden sin argumentos = simulación (exit 0)"
[ ! -e "$CONF" ] && [ ! -e "$OUTD" ] && [ ! -s "$HLOG" ] && ok "harden en seco no escribe ni ejecuta nada"
if "${HEXEC[@]}" bash "$H" --apply --yes --out "$OUTD" >>"$OUTALL" 2>&1; then bad "harden --apply aceptó authorized_keys inexistente"; else ok "harden --apply sin authorized_keys aborta"; fi
[ ! -e "$CONF" ] && [ ! -s "$HLOG" ] && ok "sin llaves: no hay 99-hardening.conf ni se ejecuta nada"

printf 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGVsZW1lbnRvRGVQcnVlYmFTZWxmdGVzdA test@selftest\n' > "$HH/.ssh/authorized_keys"
chmod 600 "$HH/.ssh/authorized_keys"
"${HEXEC[@]}" bash "$H" --dry-run --out "$OUTD" >"$T/seco.txt" 2>&1 && ok "harden --dry-run con llave: exit 0"
grep -q '100.64.0.5' "$T/seco.txt" && grep -q 'todas las interfaces' "$T/seco.txt" && ok "detecta Tailscale y marca el 81 como escucha en todas las interfaces"
grep -E 'TODAS las interfaces' "$T/seco.txt" | grep -q ':81' && ! grep -E 'TODAS las interfaces' "$T/seco.txt" | grep -qE ':(9443|443|22)\b' && ok "solo el 81 se marca (443, 22 y 9443 privado, no)"
[ ! -e "$CONF" ] && ok "dry-run con llave sigue sin escribir"

chmod 666 "$HH/.ssh/authorized_keys"
if "${HEXEC[@]}" bash "$H" --apply --yes --only ssh >>"$OUTALL" 2>&1; then bad "aceptó authorized_keys escribible por todos"; else ok "rechaza authorized_keys con permisos peligrosos (StrictModes)"; fi
chmod 600 "$HH/.ssh/authorized_keys"

if SSHD_FAIL=1 "${HEXEC[@]}" bash "$H" --apply --yes --only ssh >>"$OUTALL" 2>&1; then bad "no abortó con sshd -t fallando"; else ok "sshd -t falla: aborta"; fi
[ ! -e "$CONF" ] && ! grep -q reload "$HLOG" && ok "sshd -t falla: sin fichero y sin reload"
if SSHD_PW=yes "${HEXEC[@]}" bash "$H" --apply --yes --only ssh >>"$OUTALL" 2>&1; then bad "no detectó que otro fichero gana"; else ok "sshd -T aún permite contraseña: revierte"; fi
[ ! -e "$CONF" ] && ok "sshd -T: sin fichero tras revertir"

"${HEXEC[@]}" bash "$H" --apply --yes --out "$OUTD" >>"$OUTALL" 2>&1 && ok "harden --apply --yes (raíz temporal): exit 0"
grep -q '^PasswordAuthentication no' "$CONF" && grep -q 'reload ssh' "$HLOG" && ! grep -Eq 'restart|compose|stop|rm ' "$HLOG" && ok "SSH: fichero 99 + reload (nunca restart)"
grep -q 'install -y -q unattended-upgrades' "$HLOG" && grep -q 'Automatic-Reboot "false"' "$HR/etc/apt/apt.conf.d/52atlenza-unattended" && ok "unattended-upgrades instalado y sin reinicio automático"
[ "$(stat -c %a "$OUTD/.env")" = 600 ] && grep -q '^PANEL_BIND=100.64.0.5' "$OUTD/.env" && grep -q '^NPM_DATA=/srv/datos' "$OUTD/.env" && ok "plantillas y .env (600) con IP de Tailscale y datos detectados"
grep -q '0.0.0.0:80:80' "$OUTD/npm.compose.yml" && grep -q 'red_atlenza' "$OUTD/npm.compose.yml" && ok "NPM conserva la red de usuario y 80/443 públicos"
if grep -Eq '"0\.0\.0\.0:(81|9000|9443):' "$OUTD"/*.compose.yml; then bad "una plantilla publica un panel en 0.0.0.0"; else ok "ningún panel en 0.0.0.0 en las plantillas"; fi
# NPM con panel 81 en 127.0.0.1 (no depende de Tailscale) y plantilla coherente
grep -q 'NPM_ADMIN_BIND:-127.0.0.1}:81:81' "$OUTD/npm.compose.yml" && grep -q '^NPM_ADMIN_BIND=127.0.0.1' "$OUTD/.env" && ok "NPM: panel 81 a 127.0.0.1 por defecto"
# NPM y Portainer gestionados por compose: no se genera plantilla y se explica la edición
OUTC="$T/hout-compose"
NPM_COMPOSE_DIR=/home/x/reverse-proxy "${HEXEC[@]}" bash "$H" --apply --yes --only panels --out "$OUTC" >"$T/compose.txt" 2>&1 && ok "panels con NPM en compose: exit 0"
[ ! -e "$OUTC/npm.compose.yml" ] && [ -e "$OUTC/portainer.compose.yml" ] && ok "NPM en compose: sin plantilla de NPM (Portainer sí)"
grep -q '/home/x/reverse-proxy' "$T/compose.txt" && grep -q '127.0.0.1:81:81' "$T/compose.txt" && ok "NPM en compose: indica la carpeta y la edición del puerto"
# con sudo, lo generado queda a nombre del usuario
if [ "$(id -u)" = 0 ] && id nobody >/dev/null 2>&1; then
  OUTS="$T/hout-sudo"
  SUDO_USER=nobody "${HEXEC[@]}" bash "$H" --apply --yes --only panels --out "$OUTS" >>"$OUTALL" 2>&1
  [ "$(stat -c %U "$OUTS/.env")" = nobody ] && [ "$(stat -c %a "$OUTS/.env")" = 600 ] && ok "con sudo: el .env generado es del usuario (600)"
fi

# audit-server: INPUT=ACCEPT no es un firewall que filtre
AB="$T/abin"; mkdir -p "$AB"
printf '#!/bin/sh\necho "Status: inactive"\n' > "$AB/ufw"
printf '#!/bin/sh\nexit 1\n' > "$AB/firewall-cmd"
printf '#!/bin/sh\nprintf "table ip filter {\\n\\tchain DOCKER {\\n\\t\\tcounter accept\\n\\t}\\n\\tchain INPUT {\\n\\t\\ttype filter hook input priority filter; policy %%s;\\n\\t}\\n}\\n" "${AUDIT_NFT_POLICY:-accept}"\n' > "$AB/nft"
printf '#!/bin/sh\nprintf ":INPUT %%s [0:0]\\n:FORWARD DROP [0:0]\\n-A DOCKER -j ACCEPT\\n" "${AUDIT_NFT_POLICY:-ACCEPT}"\n' > "$AB/iptables-save"
chmod +x "$AB"/*
if [ "$(id -u)" = 0 ]; then
  PATH="$AB:$PATH" sh "$HERE/audit-server.sh" > "$T/aud1.md" 2>&1 || true
  if grep -q 'la entrada no se filtra' "$T/aud1.md" && ! grep -q 'Hay un firewall que filtra' "$T/aud1.md"; then ok "audit: INPUT=ACCEPT avisa en vez de dar ✅"; else bad "audit dio por bueno un firewall con INPUT=ACCEPT"; fi
  AUDIT_NFT_POLICY=drop PATH="$AB:$PATH" sh "$HERE/audit-server.sh" > "$T/aud2.md" 2>&1 || true
  if grep -q 'Hay un firewall que filtra la entrada' "$T/aud2.md"; then ok "audit: política INPUT=DROP sí cuenta como firewall"; else bad "audit no reconoce INPUT=DROP"; fi
fi

if "${HEXEC[@]}" bash "$H" --bind 0.0.0.0 >>"$OUTALL" 2>&1; then bad "aceptó --bind 0.0.0.0"; else ok "rechaza --bind 0.0.0.0"; fi

# ── check-backups.sh y el registro de backup-lifeos.sh (docker/crontab simulados) ──
CB="$HERE/check-backups.sh"; NOW="$(date +%s)"
bash -n "$CB" && bash "$CB" --help >>"$OUTALL" 2>&1 && ok "check-backups: sintaxis y --help"
bash -n "$HERE/../update.sh" && ok "update.sh: sintaxis"
# P3: pull de la imagen de CI y timeout en el build local
grep -q 'pull_images' "$HERE/../update.sh" && grep -q 'timeout "\$BUILD_TIMEOUT"' "$HERE/../update.sh" && ok "update.sh: pull de GHCR y timeout en el build local"
{ grep -q 'GITHUB_TOKEN' "$HERE/../../.github/workflows/image.yml" && ! grep -qE 'secrets\.[A-Z_]+' <(grep -v 'secrets.GITHUB_TOKEN' "$HERE/../../.github/workflows/image.yml"); } && ok "workflow de imagen: solo GITHUB_TOKEN, sin otros secretos"
# shellcheck disable=SC2016  # el stub se escribe tal cual, sin expandir
printf '#!/usr/bin/env bash\n[ -n "${FAKE_CRON:-}" ] && echo "30 3 * * * <RUTA>/scripts/ops/backup-lifeos.sh"\nexit 0\n' > "$T/bin/crontab"; chmod +x "$T/bin/crontab"
FAKE_CRON=1 FAKE_PSQL_OUT="$((NOW - 3600)) $((NOW - 3600)) true" bash "$CB" >"$T/cb1.txt" 2>&1 && grep -q 'Copias al día' "$T/cb1.txt" && ok "check-backups: cron + copia reciente → exit 0"
if FAKE_CRON=1 FAKE_PSQL_OUT="$((NOW - 3600)) $((NOW - 3600)) true" bash "$CB" 2>&1 | grep -q '⚠️'; then bad "aviso con las copias al día y cron"; fi
FAKE_CRON=1 FAKE_PSQL_OUT="$((NOW - 100 * 3600)) $((NOW - 100 * 3600)) true" bash "$CB" >"$T/cb2.txt" 2>&1 && bad "no avisó de una copia vieja" || grep -q 'más de 36 horas' "$T/cb2.txt" && ok "check-backups: copia vieja → aviso y exit 1"
FAKE_CRON=1 FAKE_PSQL_OUT="$((NOW - 7200)) $((NOW - 60)) false" bash "$CB" >"$T/cb3.txt" 2>&1 && bad "no avisó de la copia fallida" || grep -q 'última copia falló' "$T/cb3.txt" && ok "check-backups: última fallida → aviso"
FAKE_PSQL_OUT="0 0 " bash "$CB" >"$T/cb4.txt" 2>&1 && bad "no avisó sin copias" || grep -q 'no está activo' "$T/cb4.txt" && ok "check-backups: sin copias ni servicio → aviso de servicio inactivo"
FAKE_PSQL_FAIL=1 bash "$CB" >"$T/cb5.txt" 2>&1 && bad "no avisó con la BD ilegible" || grep -q 'No se pudo leer' "$T/cb5.txt" && ok "check-backups: BD ilegible → aviso"
# backup-lifeos.sh anota la ejecución
export FAKE_PSQL_IN="$T/psql-in.txt"; : > "$FAKE_PSQL_IN"
BACKUP_AGE_RECIPIENT="$PUB" bash "$HERE/backup-lifeos.sh" >>"$OUTALL" 2>&1 && grep -q 'insert into "BackupRun"' "$FAKE_PSQL_IN" && grep -q ' true, ' "$FAKE_PSQL_IN" && ok "backup real anota BackupRun (ok)"
: > "$FAKE_PSQL_IN"; BACKUP_AGE_RECIPIENT="$PUB" bash "$HERE/backup-lifeos.sh" --dry-run >>"$OUTALL" 2>&1; [ ! -s "$FAKE_PSQL_IN" ] && ok "backup --dry-run no anota nada"
unset FAKE_PSQL_IN

# verify-hito-0.sh: solo lectura y con la IA local apagada avisa en amarillo pero sale con 0
VH="$HERE/verify-hito-0.sh"
bash -n "$VH" && bash "$VH" --help >>"$OUTALL" 2>&1 && ok "verify-hito-0: sintaxis y --help"
LOCAL_AI_BASE_URL="http://127.0.0.1:9/v1" LOCAL_AI_ONLY=true ENV_FILE=/no/existe DATABASE_URL="" bash "$VH" --no-color >"$T/vh1.txt" 2>&1 && grep -q 'DEGRADADO / APAGADO' "$T/vh1.txt" && ok "verify-hito-0: IA local apagada → DEGRADADO y exit 0"

# queue-failed.sh: por defecto solo lee; las acciones se simulan salvo --apply; valida los argumentos
QF="$HERE/queue-failed.sh"; QID="123e4567-e89b-12d3-a456-426614174000"
bash -n "$QF" && bash "$QF" --help >>"$OUTALL" 2>&1 && ok "queue-failed: sintaxis y --help"
export FAKE_PSQL_IN="$T/qf-in.txt"; : > "$FAKE_PSQL_IN"
bash "$QF" >>"$OUTALL" 2>&1 && ! grep -qE 'update pgboss|delete from' "$FAKE_PSQL_IN" && grep -q "state = 'failed'" "$FAKE_PSQL_IN" && ok "queue-failed: listar solo lee"
: > "$FAKE_PSQL_IN"; bash "$QF" --retry --queue study-pack --dry-run >"$T/qf1.txt" 2>&1 && grep -q SIMULACIÓN "$T/qf1.txt" && ! grep -q 'update pgboss' "$FAKE_PSQL_IN" && ok "queue-failed --retry en seco no escribe"
: > "$FAKE_PSQL_IN"; bash "$QF" --discard --id "$QID" >"$T/qf2.txt" 2>&1 && grep -q SIMULACIÓN "$T/qf2.txt" && ! grep -q 'delete from' "$FAKE_PSQL_IN" && ok "queue-failed --discard sin --apply no borra"
: > "$FAKE_PSQL_IN"; bash "$QF" --retry --apply --id "$QID" >>"$OUTALL" 2>&1 && grep -q "update pgboss.job set state = 'retry'" "$FAKE_PSQL_IN" && grep -q "$QID" "$FAKE_PSQL_IN" && ok "queue-failed --retry --apply actualiza"
: > "$FAKE_PSQL_IN"; bash "$QF" --discard --apply >>"$OUTALL" 2>&1 && grep -q 'delete from pgboss.job' "$FAKE_PSQL_IN" && ok "queue-failed --discard --apply borra"
if bash "$QF" --id "x'; drop table y;--" >>"$OUTALL" 2>&1; then bad "queue-failed aceptó un id inválido"; else ok "queue-failed rechaza ids no UUID"; fi
if bash "$QF" --queue "a'b" >>"$OUTALL" 2>&1; then bad "queue-failed aceptó una cola inválida"; else ok "queue-failed rechaza nombres de cola raros"; fi
if bash "$QF" --retry --discard >>"$OUTALL" 2>&1; then bad "queue-failed aceptó --retry y --discard"; else ok "queue-failed rechaza acciones contradictorias"; fi
unset FAKE_PSQL_IN

# ── doctor.sh: entorno sano / inválido, web con 500/503/fuga y --all (curl y docker simulados; solo lectura) ──
DR="$HERE/doctor.sh"
bash -n "$DR" && bash "$DR" --help >>"$OUTALL" 2>&1 && ok "doctor: sintaxis y --help"
if bash "$DR" --nada >>"$OUTALL" 2>&1; then bad "doctor aceptó una opción desconocida"; else [ "$?" = 2 ] && ok "doctor: opción desconocida → exit 2"; fi
# shellcheck disable=SC2016  # el stub se escribe tal cual
cat > "$T/bin/curl" <<'STUB'
#!/usr/bin/env bash
# curl simulado: FAKE_HTTP_MAP="/ruta=código;..." (resto: FAKE_HTTP_DEFAULT); escribe cabeceras (-D) y cuerpo (-o) como el real.
url="" out=/dev/null hdr=/dev/null; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift ;; -D) hdr="$2"; shift ;; -m|-w|-H) shift ;; -*) ;; *) url="$1" ;; esac; shift; done
path="/${url#*://*/}"; path="${path%%\?*}"; code="${FAKE_HTTP_DEFAULT:-307}"
case ";${FAKE_HTTP_MAP:-};" in *";$path="*) code="${FAKE_HTTP_MAP#*"$path="}"; code="${code%%;*}" ;; esac
case ";${FAKE_HTTP_MAP:-};" in
  *";$path="*) ;;
  *) case "$path" in
       /api/health) code=200 ;; /api/training/apple-fitness|/api/recovery/apple-health|/api/settings/apple-fitness/test|/api/training/apple-fitness/import|/api/recovery/import/days|/api/settings/rules/import) code=405 ;; /api/shared/*|/api/report/*|/api/calendar/ics/*) code=404 ;; /api/*) code=401 ;; /login|/register|/offline|/legal/*) code=200 ;;
     esac ;;
esac
{ printf 'HTTP/1.1 %s X\r\n' "$code"; [ "$code" = 307 ] && printf 'location: /login\r\n'; [ "$path" = /login ] && printf 'content-security-policy: x\r\n'; true; } > "$hdr"
[ "$path" = /api/health ] && [ "$code" = 200 ] && printf '{"status":"ok"}' > "$out"
printf '%s' "$code"
STUB
chmod +x "$T/bin/curl"
DENV="$T/doctor.env"; DSECRET="Zk3-valor-privado-NO-DEBE-SALIR"
printf 'POSTGRES_USER=lifeos\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=lifeos\nAUTH_SECRET=abcdefghijklmnopqrstuvwxyz0123456789ABCDEF\nAUTH_URL=https://atlenza.example.org\nTOTP_ENCRYPTION_KEY=abcdefghijklmnopqrstuvwxyz0123456789ABCDEF\nOFF_USER_AGENT="Atlenza (x@example.org)"\nSTAFF_2FA_REQUIRED_FROM=2026-12-01\nTRUSTED_PROXY_HOPS=1\n' "$DSECRET" > "$DENV"; chmod 600 "$DENV"
DX=(env ENV_FILE="$DENV" DOCTOR_BASE_URL=http://127.0.0.1:3999 bash "$DR" --no-color)
"${DX[@]}" --env >"$T/d1.txt" 2>&1 && grep -q 'Sintaxis compatible' "$T/d1.txt" && ! grep -q '\[ERROR\]' "$T/d1.txt" && ! grep -q '\[AVISO\]' "$T/d1.txt" && grep -q 'Nota:' "$T/d1.txt" && ok "doctor --env: entorno sano (con comillas equilibradas) → exit 0"
DBAD="$T/doctor-bad.env"; printf 'POSTGRES_USER=lifeos\nAUTH_SECRET="%s\nAUTH_URL=http://x.example.org\r\nexport FOO=1\nPOSTGRES_PASSWORD=change-me\n' "$DSECRET" > "$DBAD"; chmod 600 "$DBAD"
if env ENV_FILE="$DBAD" bash "$DR" --env --no-color >"$T/d2.txt" 2>&1; then bad "doctor aceptó un .env inválido"; else ok ".env inválido → exit 1"; fi
grep -q 'comilla de apertura' "$T/d2.txt" && grep -q 'CRLF' "$T/d2.txt" && grep -q '«export »' "$T/d2.txt" && grep -q 'POSTGRES_DB vacía' "$T/d2.txt" && grep -q 'es la de ejemplo' "$T/d2.txt" && ok "doctor --env: detecta comilla, CRLF, export, clave crítica y contraseña de ejemplo"
[ "$(grep -c 'Solución:' "$T/d2.txt")" -ge 5 ] && ok "doctor: cada fallo trae «Solución:»"
DV3="$T/doctor-v3.env"; sed '/^STAFF_2FA_REQUIRED_FROM/d;/^TRUSTED_PROXY_HOPS/d' "$DENV" > "$DV3"; printf 'WEB_BIND=0.0.0.0\n' >> "$DV3"; chmod 600 "$DV3"
if env ENV_FILE="$DV3" bash "$DR" --env --no-color >"$T/d2b.txt" 2>&1; then bad "doctor aceptó un .env sin STAFF_2FA_REQUIRED_FROM"; else grep -q 'STAFF_2FA_REQUIRED_FROM vacía o ausente' "$T/d2b.txt" && grep -q 'TRUSTED_PROXY_HOPS=1 con WEB_BIND=0.0.0.0' "$T/d2b.txt" && ok "doctor --env: sin STAFF_2FA_REQUIRED_FROM → ERROR (clave crítica); avisa proxy de confianza + WEB_BIND=0.0.0.0"; fi
DV3E="$T/doctor-v3e.env"; sed 's/^STAFF_2FA_REQUIRED_FROM=.*/STAFF_2FA_REQUIRED_FROM=/' "$DENV" > "$DV3E"; chmod 600 "$DV3E"
if env ENV_FILE="$DV3E" bash "$DR" --env --no-color >"$T/d2d.txt" 2>&1; then bad "doctor aceptó STAFF_2FA_REQUIRED_FROM vacía"; else grep -q 'STAFF_2FA_REQUIRED_FROM vacía o ausente' "$T/d2d.txt" && grep -q 'Solución:' "$T/d2d.txt" && ok "doctor --env: STAFF_2FA_REQUIRED_FROM vacía → ERROR con solución"; fi
grep -q '^STAFF_2FA_REQUIRED_FROM=' "$(dirname "$DR")/../../.env.example" && ok ".env.example define STAFF_2FA_REQUIRED_FROM"
printf 'TRUSTED_PROXY_HOPS=9\nSTAFF_2FA_REQUIRED_FROM=ayer\n' >> "$DV3"
if env ENV_FILE="$DV3" bash "$DR" --env --no-color >"$T/d2c.txt" 2>&1; then bad "doctor aceptó TRUSTED_PROXY_HOPS/STAFF_2FA inválidos"; else grep -q 'TRUSTED_PROXY_HOPS debe ser' "$T/d2c.txt" && ok "doctor --env: TRUSTED_PROXY_HOPS fuera de 0-5 → ERROR"; fi
! grep -q "$DSECRET" "$T/d2.txt" && ! grep -q "$DSECRET" "$T/d1.txt" && ok "doctor --env: ningún valor del .env en la salida"
"${DX[@]}" --web >"$T/d3.txt" 2>&1 && grep -q 'Páginas privadas sin sesión' "$T/d3.txt" && ok "doctor --web: web sana → exit 0"
! grep -q 'atlenza.example.org' "$T/d3.txt" && ok "doctor --web: no imprime el dominio"
if FAKE_HTTP_MAP='/api/health=503' "${DX[@]}" --web >"$T/d4.txt" 2>&1; then bad "doctor no marcó el 503"; else grep -q '503 (caído)' "$T/d4.txt" && grep -q 'Solución:' "$T/d4.txt" && ok "doctor --web: /api/health 503 → ERROR con causa y solución"; fi
if FAKE_HTTP_MAP='/api/health=500;/login=500' "${DX[@]}" --web >"$T/d5.txt" 2>&1; then bad "doctor no marcó el 500"; else grep -q '/login → 500' "$T/d5.txt" && ok "doctor --web: ruta con 500 → ERROR"; fi
if FAKE_HTTP_MAP='/study=200' "${DX[@]}" --web >"$T/d6.txt" 2>&1; then bad "doctor no vio la ruta privada abierta"; else grep -q 'SIN sesión' "$T/d6.txt" && ok "doctor --web: privada con 200 sin sesión → ERROR"; fi
if FAKE_HTTP_MAP='/api/recovery/apple-health=500' "${DX[@]}" --web >"$T/d6b.txt" 2>&1; then bad "doctor no marcó el 500 de una ruta solo-POST"; else grep -q '/api/recovery/apple-health → 500' "$T/d6b.txt" && ok "doctor --web: ruta solo-POST con 500 → ERROR"; fi
FAKE_HTTP_MAP='/api/training/apple-fitness=404' "${DX[@]}" --web >"$T/d6c.txt" 2>&1 || true; grep -q 'se esperaba 405' "$T/d6c.txt" && ok "doctor --web: ruta solo-POST movida (404) → aviso"
FAKE_HTTP_MAP='/api/clubs/0/events/0/ics=404' "${DX[@]}" --web >"$T/d6d.txt" 2>&1 || true; grep -q '/api/clubs/0/events/0/ics → 404 sin sesión' "$T/d6d.txt" && ok "doctor --web: ruta de eventos del club movida (404) → aviso"
grep -q 'API solo-POST' "$T/d3.txt" && ok "doctor --web: sana comprueba las rutas solo-POST"
grep -q 'Enlaces públicos con token: uno inventado → 404' "$T/d3.txt" && ok "doctor --web: sana comprueba los enlaces públicos con token"
if FAKE_HTTP_MAP='/api/shared/plan/no-existe=200' "${DX[@]}" --web >"$T/d6e.txt" 2>&1; then bad "doctor no vio un enlace público abierto con un token inventado"; else grep -q 'sin comprobar el token' "$T/d6e.txt" && ok "doctor --web: token inventado con 200 → ERROR"; fi
FAKE_HTTP_MAP='/api/shared/plan/no-existe/ics=401' "${DX[@]}" --web >"$T/d6f.txt" 2>&1 || true; grep -q 'se esperaba 404' "$T/d6f.txt" && ok "doctor --web: enlace público que pide sesión → aviso"
FAKE_HTTP_MAP='/api/health=000' "${DX[@]}" --web >"$T/d7.txt" 2>&1 || true; grep -q 'no responde' "$T/d7.txt" && ok "doctor --web: sin respuesta → ERROR y no sigue"
# --all con docker simulado: termina, solo lee (queue-failed sin acciones) y no filtra secretos
export FAKE_PSQL_IN="$T/doctor-in.txt"; : > "$FAKE_PSQL_IN"
export DOCTOR_SCAN_DIRS="$T/no-existe"
DOCTOR_SKIP_AUDIT=1 "${DX[@]}" --all >"$T/d8.txt" 2>&1 </dev/null || true; grep -q '== Resumen ==' "$T/d8.txt" && grep -q '1. Entorno' "$T/d8.txt" && grep -q '2. Web' "$T/d8.txt" && grep -q '3. Operación' "$T/d8.txt" && ok "doctor --all: ejecuta entorno, web y operación hasta el resumen"
! grep -qiE 'update pgboss|delete from|insert into' "$FAKE_PSQL_IN" && ok "doctor --all: no escribe en la base de datos"
DOCTOR_SKIP_AUDIT=1 env ENV_FILE="$DENV" DOCTOR_BASE_URL=http://127.0.0.1:3999 bash "$DR" --no-color >"$T/d9.txt" 2>&1 </dev/null || true; grep -q '== Resumen ==' "$T/d9.txt" && grep -q '3. Operación' "$T/d9.txt" && ok "doctor sin flags ni terminal = --all"
! grep -q "$DSECRET" "$T/d8.txt" "$T/d9.txt" && ok "doctor --all: ningún valor del .env en la salida"
unset FAKE_PSQL_IN
# v3.16.1 · volcados en claro y claves privadas age. Se usa una copia de los scripts en una carpeta propia: el resultado no depende de este equipo.
RP="$T/repo"; mkdir -p "$RP/scripts" "$T/casa/.config" "$T/copias srv"; cp -r "$HERE" "$RP/scripts/ops"
KEYTXT="AGE-SECRET-KEY-1$(printf 'Q%.0s' {1..58})"
sed '$a BACKUP_DIR="'"$T/copias srv"'"' "$DENV" > "$RP/.env.production"; chmod 600 "$RP/.env.production"
doc_ops() { DOCTOR_SKIP_AUDIT=1 DOCTOR_SCAN_DIRS="$T/casa:$T/no-existe" env -u ENV_FILE bash "$RP/scripts/ops/doctor.sh" --ops --no-color </dev/null >"$1" 2>&1 || true; }
# nada que avisar: copia cifrada, .sql de un proyecto, .dump vacío, clave pública y un texto que solo nombra la clave
printf 'FAKEAGE\nPGDMP\n' > "$T/copias srv/db-2026-12-20_0330.dump.age"; printf 'select 1;\n' > "$T/casa/consulta.sql"; : > "$T/casa/vacio.dump"
printf 'age1publica\n' > "$RP/backup.pub"; printf 'guarda tu AGE-SECRET-KEY-1... fuera\n' > "$T/casa/notas.txt"
doc_ops "$T/s1.txt"; grep -q 'Sin volcados de la base de datos en claro' "$T/s1.txt" && grep -q 'Sin claves privadas age' "$T/s1.txt" && ok "doctor --ops: sin volcados ni claves → OK (sin falsos positivos)" || bad "doctor --ops: sin volcados ni claves → OK (sin falsos positivos)"
# los tres formatos: pg_dump -Fc en BACKUP_DIR (ruta con espacio), .sql.gz y .sql; y una clave privada
mkdir -p "$RP/backups-pre-update"; printf 'PGDMP\001\016\000' > "$RP/backups-pre-update/pre-update-2026-12-20_0000.dump"
printf -- '--\n-- PostgreSQL database dump\n--\n' | tee "$T/casa/a-mano.sql" | gzip > "$T/copias srv/lifeos-db-20261220T040000Z.sql.gz"
printf '# created: x\n%s\n' "$KEYTXT" > "$T/casa/.config/clave.txt"
( cd "$RP" && find . "$T/casa" "$T/copias srv" -type f -exec sha256sum {} + | sort ) > "$T/antes.sum"
doc_ops "$T/s2.txt"
grep -q '3 volcado(s) de la base de datos SIN cifrar' "$T/s2.txt" && grep -q 'pre-update-2026-12-20_0000.dump$' "$T/s2.txt" && grep -q 'copias srv/lifeos-db-20261220T040000Z.sql.gz$' "$T/s2.txt" && grep -q 'casa/a-mano.sql$' "$T/s2.txt" && ok "doctor --ops: avisa de volcados en claro (-Fc, .sql.gz y .sql)" || bad "doctor --ops: avisa de volcados en claro (-Fc, .sql.gz y .sql)"
! grep -qE 'consulta.sql|vacio.dump' "$T/s2.txt" || bad "doctor marcó un .sql normal o un fichero vacío"
grep -q 'Clave PRIVADA age en 1 fichero' "$T/s2.txt" && grep -q 'casa/.config/clave.txt$' "$T/s2.txt" && ok "doctor --ops: avisa de una clave privada age" || bad "doctor --ops: avisa de una clave privada age"
! grep -q "$KEYTXT" "$T/s2.txt" && ok "doctor --ops: no imprime la clave privada" || bad "doctor --ops: no imprime la clave privada"
( cd "$RP" && find . "$T/casa" "$T/copias srv" -type f -exec sha256sum {} + | sort ) | cmp -s - "$T/antes.sum" && ok "doctor --ops: no toca volcados ni claves" || bad "doctor --ops: no toca volcados ni claves"
printf 'BACKUP_AGE_RECIPIENT=%s\n' "$KEYTXT" >> "$RP/.env.production"; doc_ops "$T/s3.txt"
grep -q 'Clave PRIVADA age en 2 fichero' "$T/s3.txt" && ! grep -q "$KEYTXT" "$T/s3.txt" && ok "doctor --ops: ve la clave privada puesta por error en .env.production" || bad "doctor --ops: ve la clave privada puesta por error en .env.production"
cat "$T/s1.txt" "$T/s2.txt" "$T/s3.txt" >> "$OUTALL"
# v3.16.1 · update.sh: sin poder cifrar la copia previa se para antes de tocar nada. Copia propia, con git y docker simulados
# (docker solo sabe volcar; lo demás falla, así que la actualización no pasa de la copia).
UR="$T/upd"; UB="$T/ubin"; mkdir -p "$UR/scripts" "$UB"; cp "$HERE/../update.sh" "$UR/scripts/"
printf '#!/usr/bin/env bash\necho "git $*" >> "$ULOG"; echo 0123456789abcdef\n' > "$UB/git"
printf '#!/usr/bin/env bash\necho "docker $*" >> "$ULOG"\ncase "$*" in *pg_dump*) echo PGDMP-x ;; *) exit 1 ;; esac\n' > "$UB/docker"
printf '#!/bin/sh\nexit 0\n' > "$UB/sleep"; chmod +x "$UB"/*; export ULOG="$T/ulog"
upd() { : > "$ULOG"; UENV="$1"; UOUT="$2"; shift 2; ENV_FILE="$UENV" UPDATE_HEALTH_TIMEOUT=1 PATH="${UPATH:-$UB:$PATH}" bash "$UR/scripts/update.sh" --no-pull "$@" </dev/null >"$UOUT" 2>&1; }
parada() { [ ! -s "$ULOG" ] && [ ! -e "$UR/backups-pre-update" ]; }
if upd "$T/vacia.env" "$T/u1.txt"; then bad "update.sh siguió sin clave"; fi
grep -q 'Falta BACKUP_AGE_RECIPIENT' "$T/u1.txt" && grep -q -- '--sin-cifrar' "$T/u1.txt" && parada && ok "update.sh sin clave → se para sin tocar nada" || bad "update.sh sin clave → se para sin tocar nada"
if upd "$T/privada.env" "$T/u2.txt"; then bad "update.sh aceptó una clave privada"; fi
grep -q 'nunca la privada' "$T/u2.txt" && ! grep -q 'NO-DEBE-SALIR' "$T/u2.txt" && parada && ok "update.sh con la clave privada → se para sin imprimirla" || bad "update.sh con la clave privada → se para sin imprimirla"
rm "$T/sinage/docker"; ln -s "$UB/docker" "$T/sinage/docker"; ln -s "$UB/git" "$T/sinage/git"; for c in grep mkdir; do ln -s "$(command -v "$c")" "$T/sinage/$c"; done
if UPATH="$T/sinage" upd "$T/clave.env" "$T/u3.txt"; then bad "update.sh siguió sin age"; fi
grep -q 'Falta el programa age' "$T/u3.txt" && parada && ok "update.sh sin age → se para sin tocar nada" || bad "update.sh sin age → se para sin tocar nada"
if upd "$T/clave.env" "$T/u4.txt" --sin-cifra; then bad "update.sh aceptó una opción mal escrita"; fi
grep -q 'Opción desconocida' "$T/u4.txt" && parada && ok "update.sh rechaza una opción desconocida" || bad "update.sh rechaza una opción desconocida"
upd "$T/clave.env" "$T/u5.txt" || true
UD="$(find "$UR/backups-pre-update" -type f)"; case "$UD" in *.dump.age) [ "$(head -n 1 "$UD")" = FAKEAGE ] && ok "update.sh con clave → copia previa cifrada" || bad "update.sh: la copia .age no pasó por age" ;; *) bad "update.sh no cifró la copia previa: $UD" ;; esac
rm -r "$UR/backups-pre-update"; upd "$T/vacia.env" "$T/u6.txt" --sin-cifrar || true
UD="$(find "$UR/backups-pre-update" -type f)"; case "$UD" in *.dump) [ "$(stat -c %a "$UD")" = 600 ] && grep -q 'copia SIN cifrar' "$T/u6.txt" && ok "update.sh --sin-cifrar → en claro (600) y con aviso" || bad "update.sh --sin-cifrar: permisos o aviso" ;; *) bad "update.sh --sin-cifrar no copió: $UD" ;; esac
if [ "$(id -u)" = 0 ] && id nobody >/dev/null 2>&1 && command -v runuser >/dev/null; then
  chmod 755 "$T"; chmod 700 "$T/copias srv"
  runuser -u nobody -- env PATH="$PATH" HOME=/nonexistent DOCTOR_SKIP_AUDIT=1 DOCTOR_SCAN_DIRS="$T/casa" bash "$RP/scripts/ops/doctor.sh" --ops --no-color </dev/null >"$T/s4.txt" 2>&1 || true
  grep -q 'búsqueda parcial' "$T/s4.txt" && ok "doctor --ops: sin permisos para leer todo, lo dice" || bad "doctor --ops: sin permisos para leer todo, lo dice"
fi
cat "$T/d1.txt" "$T/d2.txt" "$T/d8.txt" >> "$OUTALL"

if grep -q "$FAKEPW" "$OUTALL"; then bad "aparece la contraseña ficticia en la salida"; fi
ok "sin secretos en la salida"
echo "Todo correcto."
