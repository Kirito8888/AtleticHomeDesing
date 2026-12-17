#!/bin/sh
# AT12 (v3.10): mide «Hoy», /training, /recovery y /nutrition a 390 px DOS veces y compara (± 10 %). Solo mide.
# Uso: npm run -s build && sh scripts/dev/perf.sh [--out docs/rendimiento-v3-10.md]
# Necesita la BD de desarrollo (session-start.sh), VAPID en .env.local y CHROMIUM_PATH (o el Chromium de Playwright).
# Salidas: /tmp/atlenza-perf/run1.json, run2.json; con --out escribe la tabla entre <!-- perf:start --> y <!-- perf:end -->.
# Código de salida 2 = alguna cifra difiere más de un 10 % entre pasadas.
set -e
cd "$(dirname "$0")/../.."
set -a; . ./.env.local; set +a
export BASE_URL=${BASE_URL:-http://localhost:3100}
mkdir -p /tmp/atlenza-perf
# Un solo arranque para las dos pasadas: reiniciar entre ellas añadía un sesgo de ~40 ms a la carga con caché vacía.
sh scripts/dev/serve.sh true
for n in 1 2; do
  PERF_JSON=/tmp/atlenza-perf/run$n.json npx tsx scripts/dev/perf.mts
done
npx tsx scripts/dev/perf.mts --compare /tmp/atlenza-perf/run1.json /tmp/atlenza-perf/run2.json "$@"
