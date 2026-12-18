#!/bin/sh
# E2E contra :3100. Uso: e2e.sh <suite…> (p. ej. e2e:v110) o e2e.sh all (build + todas las suites).
cd "$(dirname "$0")/../.."
set -a; . ./.env.local; set +a
export BASE_URL=http://localhost:3100 SHOTS_DIR=/tmp/atlenza-shots
export CHROMIUM_PATH=${CHROMIUM_PATH:-$(ls -d /opt/pw-browsers/chromium-*/chrome-linux/chrome 2>/dev/null | head -1)}
if [ "$1" = all ]; then
  npm run -s build > /tmp/atlenza-build.log 2>&1 || { echo "BUILD FALLA (ver /tmp/atlenza-build.log)"; exit 1; }
  set -- e2e e2e:plan e2e:v14 e2e:v15 e2e:v16 e2e:v17 e2e:v18 e2e:v19 e2e:v110 e2e:salto e2e:v20a e2e:v20b e2e:v20c e2e:v20d e2e:v20e e2e:v21a e2e:v21b e2e:v21c e2e:v22a e2e:v22b e2e:v23a e2e:v23b e2e:v23c e2e:v23d e2e:v24a e2e:v24b e2e:v24c e2e:v25a e2e:v25b e2e:v25c e2e:v25d e2e:v25e e2e:v25f e2e:v25g e2e:v25h e2e:v25i e2e:v25j e2e:v25k e2e:v25l e2e:v25m e2e:v25n e2e:v25o e2e:quest e2e:v26pack e2e:v29a e2e:v210a e2e:practica e2e:noeval e2e:v30d e2e:v30g e2e:v30h e2e:macros e2e:historial e2e:sinred e2e:gasto e2e:energia e2e:nutrientes e2e:diario e2e:propios e2e:asesor e2e:informe e2e:referencia e2e:exportar e2e:eventos e2e:entrenadora e2e:apple e2e:health e2e:bioimpedancia e2e:graficos e2e:disponibilidad e2e:puntuaciones e2e:ayuno e2e:dietas e2e:biometria e2e:nutricionista e2e:menus e2e:alergenos e2e:series e2e:applediag e2e:reglas e2e:lanzamientos e2e:vuelta e2e:fuerza e2e:manana e2e:cierre e2e:domingo e2e:hoy-atleta e2e:plan-json e2e:competir e2e:sesion e2e:a11y e2e:v30t e2e:security
fi
fail=0
for s in "$@"; do
  if [ "$s" = e2e:security ]; then sh scripts/dev/serve.sh false
  elif [ "$s" = e2e:propios ] || [ "$s" = e2e:asesor ]; then LIFEOS_FAKE_AI=0 LOCAL_AI_ONLY=true LOCAL_AI_BASE_URL=http://127.0.0.1:39998/v1 sh scripts/dev/serve.sh true  # NC3: IA local simulada por la suite
  elif [ "$s" = e2e:v30d ]; then STAFF_2FA_REQUIRED_FROM=2000-01-01 sh scripts/dev/serve.sh true  # v3.0 D: 2FA de staff ya exigida
  else pgrep -f next-server >/dev/null || sh scripts/dev/serve.sh true; fi
  if npm run -s "$s" > "/tmp/atlenza-$s.log" 2>&1; then echo "OK $s"; else echo "FALLA $s"; tail -15 "/tmp/atlenza-$s.log"; fail=1; fi
  { [ "$s" = e2e:security ] || [ "$s" = e2e:v30d ] || [ "$s" = e2e:propios ] || [ "$s" = e2e:asesor ]; } && sh scripts/dev/serve.sh true
done
exit $fail
