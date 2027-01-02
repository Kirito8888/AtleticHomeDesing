#!/bin/sh
# E2E contra :3100. Uso: e2e.sh <suite|grupo…> (p. ej. e2e:v110, v3.8 o «v3.7 e2e:asesor») o e2e.sh all (build + todas).
# Grupos por versión (AT14): no compilan (como una suite suelta: antes `npm run -s build`). Una suite nueva va en su
# grupo y en ALL_REST si no tiene versión de grupo; `src/test/e2e-groups.test.ts` vigila que ninguna se quede fuera.
cd "$(dirname "$0")/../.."
set -a; . ./.env.local; set +a
export BASE_URL=http://localhost:3100 SHOTS_DIR=/tmp/atlenza-shots BACKUP_VIEW_DIR=/tmp/atlenza-copias
# Chromium: el del entorno, o el preinstalado (enlace /opt/pw-browsers/chromium; la carpeta es chrome-linux o chrome-linux64)
[ -n "$CHROMIUM_PATH" ] || CHROMIUM_PATH=$(ls -d /opt/pw-browsers/chromium /opt/pw-browsers/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1)
export CHROMIUM_PATH
V3_7="e2e:reglas e2e:lanzamientos e2e:vuelta e2e:fuerza"
V3_8="e2e:manana e2e:cierre e2e:domingo e2e:hoy-atleta"
V3_9="e2e:plan-json e2e:competir"
V3_10="e2e:sesion"
V3_16="e2e:video"
V3_17="e2e:comparar-video"
V3_18="e2e:medir-video"
V3_21="e2e:superseries"
V3_22="e2e:habitos"
V3_23="e2e:finanzas"
V3_24="e2e:tarjetas"
V3_25="e2e:cocina"
V3_26="e2e:clubes"
V3_27="e2e:atletismo"
V3_28="e2e:compartir-video"
V3_29="e2e:figura e2e:musculos e2e:lesiones3d e2e:catalogo e2e:buscador e2e:barra e2e:movimiento"
ALL_REST="e2e e2e:plan e2e:v14 e2e:v15 e2e:v16 e2e:v17 e2e:v18 e2e:v19 e2e:v110 e2e:salto e2e:v20a e2e:v20b e2e:v20c e2e:v20d e2e:v20e e2e:v21a e2e:v21b e2e:v21c e2e:v22a e2e:v22b e2e:v23a e2e:v23b e2e:v23c e2e:v23d e2e:v24a e2e:v24b e2e:v24c e2e:v25a e2e:v25b e2e:v25c e2e:v25d e2e:v25e e2e:v25f e2e:v25g e2e:v25h e2e:v25i e2e:v25j e2e:v25k e2e:v25l e2e:v25m e2e:v25n e2e:v25o e2e:quest e2e:v26pack e2e:v29a e2e:v210a e2e:practica e2e:noeval e2e:v30d e2e:v30g e2e:v30h e2e:macros e2e:historial e2e:sinred e2e:gasto e2e:energia e2e:nutrientes e2e:diario e2e:propios e2e:asesor e2e:informe e2e:referencia e2e:exportar e2e:eventos e2e:entrenadora e2e:apple e2e:health e2e:bioimpedancia e2e:graficos e2e:disponibilidad e2e:puntuaciones e2e:ayuno e2e:dietas e2e:biometria e2e:nutricionista e2e:menus e2e:alergenos e2e:salud e2e:series e2e:applediag"
ALL_TAIL="e2e:a11y e2e:v30t e2e:security"
if [ "$1" = all ]; then
  npm run -s build > /tmp/atlenza-build.log 2>&1 || { echo "BUILD FALLA (ver /tmp/atlenza-build.log)"; exit 1; }
  set -- $ALL_REST $V3_7 $V3_8 $V3_9 $V3_10 $V3_16 $V3_17 $V3_18 $V3_21 $V3_22 $V3_23 $V3_24 $V3_25 $V3_26 $V3_27 $V3_28 $V3_29 $ALL_TAIL
else
  args=""
  for a in "$@"; do
    case "$a" in
      v3.7) args="$args $V3_7" ;;
      v3.8) args="$args $V3_8" ;;
      v3.9) args="$args $V3_9" ;;
      v3.10) args="$args $V3_10" ;;
      v3.16) args="$args $V3_16" ;;
      v3.17) args="$args $V3_17" ;;
      v3.18) args="$args $V3_18" ;;
      v3.21) args="$args $V3_21" ;;
      v3.22) args="$args $V3_22" ;;
      v3.23) args="$args $V3_23" ;;
      v3.24) args="$args $V3_24" ;;
      v3.25) args="$args $V3_25" ;;
      v3.26) args="$args $V3_26" ;;
      v3.27) args="$args $V3_27" ;;
      v3.28) args="$args $V3_28" ;;
      v3.29) args="$args $V3_29" ;;
      e2e*) args="$args $a" ;;
      *) echo "grupo o suite desconocida: $a (grupos: v3.7 v3.8 v3.9 v3.10 v3.16 v3.17 v3.18 v3.21 v3.22 v3.23 v3.24 v3.25 v3.26 v3.27 v3.28 v3.29 all)"; exit 2 ;;
    esac
  done
  set -- $args
fi
fail=0
for s in "$@"; do
  if [ "$s" = e2e:security ]; then sh scripts/dev/serve.sh false
  elif [ "$s" = e2e:propios ] || [ "$s" = e2e:asesor ]; then LIFEOS_FAKE_AI=0 LOCAL_AI_ONLY=true LOCAL_AI_BASE_URL=http://127.0.0.1:29998/v1 sh scripts/dev/serve.sh true  # NC3: IA local simulada por la suite
  elif [ "$s" = e2e:v30d ]; then STAFF_2FA_REQUIRED_FROM=2000-01-01 sh scripts/dev/serve.sh true  # v3.0 D: 2FA de staff ya exigida
  else pgrep -f next-server >/dev/null || sh scripts/dev/serve.sh true; fi
  if npm run -s "$s" > "/tmp/atlenza-$s.log" 2>&1; then echo "OK $s"; else echo "FALLA $s"; tail -15 "/tmp/atlenza-$s.log"; fail=1; fi
  { [ "$s" = e2e:security ] || [ "$s" = e2e:v30d ] || [ "$s" = e2e:propios ] || [ "$s" = e2e:asesor ]; } && sh scripts/dev/serve.sh true
done
exit $fail
