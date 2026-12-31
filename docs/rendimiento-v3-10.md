# Rendimiento v3.10 · AT12 (solo medir)

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

Medida, no optimización: no se ha tocado código de producto ni la BD. Lo que se arregle es AT13, y solo sobre estos puntos.

## Cómo reproducirlo
```bash
npm run -s build && sh scripts/dev/perf.sh --out docs/rendimiento-v3-10.md
```
`scripts/dev/perf.sh` arranca el build en `:3100` (`serve.sh`), lanza **dos pasadas** de `scripts/dev/perf.mts` sobre el mismo servidor y las
compara (sale con código 2 si alguna cifra difiere más de un 10 %). Cada pasada crea su propia atleta **sintética** con el mismo volumen
(180 entrenos de fuerza/técnica/pista, 90 días de recuperación, 120 tomas, 30 controles de la mañana, 2 reglas, una sesión planificada hoy
y una competición). Necesita la BD de desarrollo, VAPID en `.env.local` y `CHROMIUM_PATH`. Opciones: `PERF_RUNS` (25), `PERF_COLD` (9).

Qué mide por ruta, a 390×844 (móvil, táctil):
- **TTFB, FCP y load** con caché caliente: mediana de 25 visitas **intercaladas** entre las cuatro rutas, tras dos rondas de calentamiento.
- **Carga con caché vacía** (contexto nuevo con la misma sesión): mediana de 9; de ahí salen también el **JS descargado** (nº, KB por la red y descomprimidos) y el tamaño del **HTML**.
- **JS por ruta según el build:** manifiesto de referencias de cliente de cada página (`.next/server/app/(app)/…/page_client-reference-manifest.js`): JS de los layouts frente al propio de la página.
- **Consultas:** log de Postgres de desarrollo (`log_min_duration_statement = 0`, como `e2e/v24a.mts`), no el log de Prisma: así no hay que tocar
  `src/lib/prisma.ts`. Cada operación de Prisma es una o más sentencias; se cuentan **sentencias**. «SSR» = solo el documento (petición sin
  navegador: ni prefetch ni fetch del cliente); «visita» = navegación completa hasta reposo de red (SSR + prefetch RSC de los enlaces + `/api/`).
  Mediana de 3, con desglose por tabla.

### Qué NO dice
- [Seguro] **Contenedor ≠ servidor real:** Postgres en la misma máquina (latencia de red ≈ 0), sin carga concurrente, Chromium sin limitar la CPU.
  Las cifras absolutas de tiempo no se trasladan; **el nº de consultas, de peticiones y los KB sí**.
- [Seguro] **Estabilidad (criterio ± 10 %):** consultas, peticiones, KB de JS y de HTML son **idénticos** entre pasadas (salvo ±3 consultas
  por los prefetch). Los tiempos con caché caliente quedan dentro de ± 10 %. La **carga con caché vacía no es estable a ± 10 % en este contenedor**:
  en la medida final `/training` dio 181 vs 204 ms (11 %), y en ensayos previos hubo diferencias del 15–35 %. Además, **reiniciar el servidor entre
  pasadas añadía ~40 ms sistemáticos** a esa columna en la segunda; por eso `perf.sh` usa un solo arranque. Esa columna es **orientativa**: no se usa
  para ordenar los peores puntos.
- [Seguro] «ms BD» es el tiempo que Postgres dice haber gastado ejecutando (sin red ni Prisma); por debajo de ~15 ms es ruido y no explica el TTFB.
  Para que no marque inestabilidad por 3 ms, la comparación acepta ± 3 ms en esa columna (y ± 5 ms en TTFB, ± 8 en FCP/load, ± 15 en la carga
  con caché vacía): eso relaja el ± 10 % donde la cifra es pequeña, y queda dicho aquí.
- Ninguna de las cuatro rutas hace `fetch` a `/api/` después de cargar (columna «fetch /api tras cargar» = 0): todo llega en el render del servidor.

## Resultado
<!-- perf:start -->
Pasada 1: 2026-12-17 12:49 · pasada 2: 2026-12-17 12:52 · 25 visitas intercaladas por ruta (mediana) · carga con caché vacía y BD: mediana de 9 y 3 · 390×844 · datos sintéticos: 180 entrenos, 90 días de recuperación, 120 tomas de comida, 30 controles de la mañana, 2 reglas activas.

Cada celda es «pasada 1 / pasada 2»; ⚠ = difieren más de un 10 % (y más que el margen absoluto del reloj: 5 ms TTFB, 8 ms FCP/load, 15 ms la carga con caché vacía, 2–3 consultas).

| Ruta | TTFB mediana (ms) | FCP (ms) | load (ms) | load caché vacía (ms) | fetch /api tras cargar | Consultas SSR | Consultas visita | ms BD visita | JS (nº · KB red · KB descomp.) | HTML (KB) |
|---|---|---|---|---|---|---|---|---|---|---|
| «Hoy» (`/`) | 42 / 46 | 120 / 120 | 118 / 117 | 206 / 214 | 0 / 0 | 123 / 123 | 199 / 199 | 10.5 / 13.4 | 17 · 264 · 840 / 17 · 264 · 840 | 97 / 97 |
| `/training` | 39 / 37 | 120 / 116 | 120 / 114 | 181 / 204 ⚠ | 0 / 0 | 40 / 37 | 88 / 85 | 6.1 / 6.1 | 16 · 250 · 792 / 16 · 250 · 792 | 156 / 156 |
| `/recovery` | 27 / 27 | 112 / 104 | 109 / 104 | 176 / 173 | 0 / 0 | 20 / 20 | 54 / 54 | 3.6 / 3.0 | 16 · 253 · 802 / 16 · 253 · 802 | 102 / 102 |
| `/nutrition` | 34 / 35 | 108 / 116 | 110 / 112 | 195 / 189 | 0 / 0 | 40 / 40 | 60 / 57 | 3.1 / 1.5 | 17 · 267 · 852 / 17 · 267 · 852 | 80 / 79 |

JS por ruta según el build (`.next`, mismo en las dos pasadas):

| Ruta | JS de layouts (KB, sin comprimir) | JS propio de la página (KB) | de ello, trozos compartidos por las 4 páginas (KB) |
|---|---|---|---|
| «Hoy» (`/`) | 197 | 215 | 15w0lzywtu74_.js 110 |
| `/training` | 197 | 167 | 15w0lzywtu74_.js 110 |
| `/recovery` | 197 | 177 | 15w0lzywtu74_.js 110 |
| `/nutrition` | 197 | 227 | 15w0lzywtu74_.js 110 |

Detalle (pasada 1):
- «Hoy» (`/`) · primera visita TTFB 69 ms, load 117 ms · p90 TTFB 58 / load 133 ms · peticiones al servidor en la visita: 31
  - Tablas (SSR): TrainingSession 18, RecoveryMetrics 11, AthleteProfile 8, TechnicalSession 7, AthleteRule 4, ReturnProtocol 4
  - Tablas (visita): User 35, TrainingSession 24, RecoveryMetrics 12, AthleteProfile 11, TechnicalSession 10, TechnicalAttempt 7
  - JS más pesado: 0k9q77bp0fn3k.js 230 KB, 2ftncwtppwkfx.js 158 KB, 15w0lzywtu74_.js 110 KB
- `/training` · primera visita TTFB 52 ms, load 140 ms · p90 TTFB 45 / load 136 ms · peticiones al servidor en la visita: 46
  - Tablas (SSR): TrainingSession 7, TechnicalSession 4, (multilínea) 3, AthleteProfile 3, TrackSession 3, TrackInterval 3
  - Tablas (visita): User 46, TrainingSession 7, AthleteProfile 4, TechnicalSession 4, (multilínea) 4, TrackSession 3
  - JS más pesado: 0k9q77bp0fn3k.js 230 KB, 2ftncwtppwkfx.js 158 KB, 15w0lzywtu74_.js 110 KB
- `/recovery` · primera visita TTFB 35 ms, load 126 ms · p90 TTFB 38 / load 123 ms · peticiones al servidor en la visita: 29
  - Tablas (SSR): AthleteProfile 3, User 2, RecoveryMetrics 2, TrainingSession 2, Consent 1, HealthSyncConflict 1
  - Tablas (visita): User 29, AthleteProfile 4, (multilínea) 4, Consent 2, RecoveryMetrics 2, PageUsage 2
  - JS más pesado: 0k9q77bp0fn3k.js 230 KB, 2ftncwtppwkfx.js 158 KB, 15w0lzywtu74_.js 110 KB
- `/nutrition` · primera visita TTFB 44 ms, load 89 ms · p90 TTFB 47 / load 128 ms · peticiones al servidor en la visita: 15
  - Tablas (SSR): AthleteProfile 5, FoodProduct 4, Macros 3, TrainingSession 3, RecoveryMetrics 3, User 2
  - Tablas (visita): User 15, AthleteProfile 6, FoodProduct 4, (multilínea) 4, Macros 3, TrainingSession 3
  - JS más pesado: 0k9q77bp0fn3k.js 230 KB, 2ftncwtppwkfx.js 158 KB, 15w0lzywtu74_.js 110 KB

Fuera de ± 10 %:
- /training · load caché vacía: 181 vs 204 ms (11 %)
<!-- perf:end -->

## Los 5 peores puntos y su causa probable
Ordenados por lo que más pesaría en un móvil real con la BD a 1–2 ms de red (que es lo que se trasladaría del contenedor al servidor).

1. **«Hoy» hace 123 sentencias SQL en el render del servidor (199 en la visita completa), 3–6 veces más que las otras rutas, y tiene el TTFB más alto (42–46 ms).**
   - [Seguro] El recuento por tabla: `TrainingSession` 18, `RecoveryMetrics` 11, `AthleteProfile` 8, `TechnicalSession` 7, `AthleteRule` 4, `ReturnProtocol` 4 y ~45 tablas más con 1–3 lecturas cada una.
   - [Seguro] La página (`src/app/(app)/(home)/page.tsx:61`) lanza 11 cargas en paralelo y `getDashboard` otras 15 en paralelo (`src/lib/dashboard.ts:28`) más 3 en una segunda ronda (`:70`) (rendimiento, recuperación, día de nutrición, presupuestos, tareas, lesiones, reglas, salud de la mujer, hábitos, exámenes, material…); después `athleteToday` (`page.tsx:90`) hace su propia ronda.
   - [Probable] Varias de esas funciones vuelven a leer las mismas filas: sesiones de hoy y de los últimos días (dashboard, `athleteToday`, `returnProposal`, `nextCompeteStatus`, reglas), las métricas de recuperación (dashboard, reglas, día de nutrición, gasto) y columnas sueltas del perfil. `getPrefs` ya está memoizado por petición (`React.cache`); las otras lecturas del perfil no. No he trazado cuántas salen de cada servicio.
   - [Suponiendo] En el servidor real, con el pool de 5 conexiones (`DB_POOL_MAX`) y 1–2 ms por ida y vuelta, 123 sentencias son del orden de 25–50 ms más de TTFB; aquí son ~10 ms de BD porque la red es local.
2. **Cada página descarga 790–850 KB de JS (250–267 KB comprimidos) en la primera visita, y 110 KB de ellos son la librería de validación `zod`, que va en las cuatro páginas.**
   - [Seguro] El trozo `15w0lzywtu74_.js` (110 KB) contiene `zod` (cadenas propias de la librería) y está en la entrada de las cuatro páginas: es el 50–65 % del JS propio de cada página (167–227 KB). El resto es compartido: `react-dom` (230 KB), el router de Next (158 KB) y los layouts (197 KB en total).
   - [Seguro] Por dónde entra (seguido por las importaciones del código fuente, no del bundle): «Hoy» por `components/today/quick-log.tsx → finance/finance-forms.tsx → lib/finance/ledger.ts → lib/dates.ts` y por `nutrition/fasting-today.tsx → lib/nutrition/fasting.ts`; `/training` por `training/history-import.tsx → lib/training/history-import.ts → lib/finance/bank-import.ts`; `/recovery` por `cycle-card`, `injuries-panel`, `health-conflicts`, `hrv-import` y `apple-import`; `/nutrition` por `day-zone → add-menu → food-ai → lib/nutrition/planning.ts`.
   - [Probable] Esos componentes de cliente usan funciones puras o tipos de módulos que además declaran esquemas zod para el servidor; separar los esquemas quitaría el trozo del cliente. No he comprobado si alguno valida de verdad en el navegador.
3. **El prefetch de enlaces multiplica las peticiones: `/training` hace 46 peticiones al servidor y 46 lecturas de `User` en una visita (37 sentencias de SSR → 85–88 en total); «Hoy» 31, `/recovery` 29.**
   - [Seguro] Recuentos de la tabla y del desglose: en la visita completa `User` pasa de 2 lecturas (SSR) a 46 (`/training`), 35 («Hoy»), 29 (`/recovery`) y 15 (`/nutrition`). `/training` tiene 81 enlaces internos distintos en la página.
   - [Probable] Next pide en segundo plano el contenido (RSC) de los enlaces visibles y cada una de esas peticiones pasa por la comprobación de sesión, que lee `User` (revocación por `sessionVersion`). Es lo mismo que se vio en v2.4 B5 con `e2e:v24b`: `React.cache` no lo comparte porque son peticiones distintas.
   - [Suponiendo] En el servidor real compite con la carga de la propia página por el pool de 5 conexiones justo durante la hidratación.
4. **`/training` sirve el HTML más grande: 156 KB, la mitad (78 KB) es la carga RSC incrustada.**
   - [Seguro] 156 KB frente a 79–102 KB de las otras; la parte `self.__next_f.push(…)` suma 78 KB (frente a 17–38 KB en las otras).
   - [Probable] La lista de sesiones y sus datos (tipo, marcas, intervalos: `TrackInterval`, `TechnicalAttempt` en el SSR) viajan dos veces, como HTML y como datos de React para hidratar, con 180 entrenos sintéticos. Crece con el historial. [Suponiendo] que la mayor parte sea la lista y no los widgets: no he desglosado el payload por componente.
5. **Entre el primer byte y la carga se van 70–80 ms con caché caliente (TTFB 27–46 → load 104–120 ms) y ~180–210 ms con caché vacía; el FCP llega casi a la vez que el load.**
   - [Seguro] Las cifras de la tabla: el tiempo de cliente es parecido en las cuatro rutas, independientemente del TTFB.
   - [Probable] Es el coste fijo de evaluar e hidratar el JS compartido (punto 2: ~800 KB descomprimidos, de los que ~585 KB son react-dom, router y layouts) más el HTML, no algo de una página concreta.
   - [Suponiendo] En un móvil de gama media (CPU 4–6 veces más lenta que este contenedor) ese tramo se multiplica y pasa a ser mayor que el TTFB; la única forma de saberlo es medirlo en el teléfono (o con limitación de CPU, que este script no aplica).

**Lo que no es un problema según estas cifras:** `/recovery` (20 sentencias, TTFB 27 ms) y `/nutrition` (40 sentencias, TTFB 34 ms); el tiempo en BD de las cuatro rutas (≤ 13 ms).
Para AT13 [Probable]: el punto 1 (consultas de «Hoy») y el 2 (zod en el cliente) son los únicos con un arreglo acotado y medible con este mismo script; el 3 exige tocar la revocación o el prefetch y conviene decidirlo con la usuaria.

## AT13 · Optimizar solo lo medido (antes / después)
Mismo script (`npm run -s build && sh scripts/dev/perf.sh`), mismo contenedor y misma forma de datos sintéticos. **«Antes»** = el build de
`main` sin cambios, medido en este contenedor al empezar AT13 (no se reutilizan las cifras de la tabla de AT12, que salen de otro contenedor:
aquí los tiempos son ~5–10 ms más altos en todas las rutas). **«Después»** = build final. Cada celda es «pasada 1 / pasada 2». El bloque
`perf:start…perf:end` de arriba se deja con la medida de AT12; la medida de AT13 está aquí.

**Lo incómodo primero** [Seguro]: los dos cambios que se quedan mejoran lo que AT12 midió como problema (nº de sentencias y KB de JS), pero
**en este contenedor no se traduce en tiempo**: TTFB, FCP y load quedan dentro del ruido (± 5–10 ms) y con la CPU limitada ×4 la carga con
caché vacía varía ± 15 % entre ejecuciones idénticas, más que cualquier diferencia entre antes y después. La ganancia en tiempo en el servidor
real y en un móvil es [Suponiendo] (ver cada punto); no la he podido demostrar aquí.

| Ruta | | TTFB (ms) | FCP (ms) | load (ms) | load caché vacía (ms) | Consultas SSR | Consultas visita | JS (nº · KB red · KB descomp.) | JS propio de la página (KB, build) |
|---|---|---|---|---|---|---|---|---|---|
| «Hoy» (`/`) | antes | 50 / 52 | 128 / 132 | 131 / 128 | 220 / 226 | **123 / 123** | 199 / 199 | 17 · 264 · 840 | 215 |
| | después | 54 / 50 | 144 / 128 | 137 / 133 | 221 / 202 | **99 / 96** | 172 / 169 | **16 · 229 · 722** | **98** |
| `/training` | antes | 45 / 44 | 136 / 124 | 131 / 126 | 205 / 210 | 37 / 37 | 88 / 88 | 16 · 250 · 792 | 167 |
| | después | 43 / 44 | 136 / 132 | 131 / 133 | 200 / 209 | 40 / 37 | 85 / 88 | **15 · 218 · 681** | **56** |
| `/recovery` | antes | 31 / 28 | 124 / 112 | 117 / 109 | 190 / 179 | 20 / 22 | 54 / 57 | 16 · 253 · 802 | 177 |
| | después | 33 / 30 | 120 / 120 | 120 / 124 | 177 / 176 | 23 / 20 | 54 / 56 | **15 · 217 · 681** | **56** |
| `/nutrition` | antes | 39 / 37 | 120 / 116 | 115 / 115 | 183 / 190 | 40 / 40 | 60 / 58 | 17 · 267 · 852 | 227 |
| | después | 41 / 39 | 128 / 128 | 124 / 125 | 187 / 200 | 38 / 38 | 59 / 56 | **16 · 235 · 740** | **115** |

Las diferencias de ±3 sentencias entre pasadas (`/training` 40/37, `/recovery` 23/20, «Hoy» 99/96) son las mismas que AT12 ya anotó: una
lectura de `User` de más en la primera petición de la pasada; no son del cambio.

### Cambio 1 · Lecturas repetidas de «Hoy» (punto 1) — se queda
- **Qué:** memo por petición (`React.cache`, como ya hacían `getPrefs` y `currentSession`) en las lecturas que varios servicios de «Hoy» repetían
  con los mismos argumentos: reglas activas (`activeRules`, y `activeRulesMany` con una sola persona), entradas de las reglas (`loadRuleInputs`;
  `throwWeeks` lee ahora la ventana de 63 días de las reglas cuando le bastan ≤ 8 semanas, porque filtra por semana y el resultado es el mismo),
  perfil de energía (`energyProfile`), MLG (`fatFreeMass`, con la báscula aparte `latestBia` porque la salud de la mujer la pide con otro peso),
  ISAK (`listBodyComposition`), perfil básico (`lib/profile/basics.ts`: fecha de nacimiento, sexo, altura y peso, que pedían por separado el
  basal, el ayuno y la salud de la mujer) y el protocolo de vuelta activo (`latestActiveProtocol`, que leían el semáforo y el escalón).
- **Antes → después (SSR de «Hoy»):** [Seguro] 123 → 96–99 sentencias (−20 a −22 %); visita completa 199 → 169–172. Por tabla:
  `AthleteRule` 4 → 1, `ReturnProtocol` 4 → 2, `BodyComposition` 3 → 1, `TrainingSession` 18 → 14, `RecoveryMetrics` 11 → 7,
  `AthleteProfile` 8 → 3, `TechnicalSession` 7 → 5. `/training`, `/recovery` y `/nutrition` sin cambio (fuera de ±3).
- **Tiempo:** [Seguro] TTFB de «Hoy» 50/52 → 54/50 ms: sin cambio medible; con Postgres local cada sentencia cuesta ~0,1 ms y van en paralelo.
  [Suponiendo] en el servidor real (1–2 ms por ida y vuelta, pool de 5 conexiones) son ~25 sentencias menos compitiendo por el pool: del orden
  de 5–15 ms de TTFB; solo se sabrá midiendo allí.
- **Seguridad del memo:** [Probable] ninguna ruta escribe y vuelve a leer estas funciones en el mismo render (lo comprobé por sus llamadas);
  «Aceptar» un escalón (`acceptStep`) relee el protocolo con la lesión y bajo candado, sin memo. Los resultados memoizados no se mutan.
- **Lo que queda** (no tocado): ~45 tablas con 1–3 lecturas cada una por los widgets de «Hoy» y 14 lecturas de `TrainingSession` con
  `select` y ventanas distintas; juntarlas es rediseñar los servicios, no un arreglo acotado.

### Cambio 2 · `zod` fuera del JS de cliente (punto 2) — se queda
- **Qué:** las funciones puras y etiquetas que usaban los componentes de cliente salen de los módulos con esquemas a módulos sin zod, que el
  original reexporta (los importadores de servidor no cambian): `isoDate` → `lib/date-schema.ts` (así `lib/dates.ts` queda sin zod; 63
  importadores actualizados), `parseCsv`/`detectDelimiter` → `lib/csv-parse.ts`, `quantity` → `lib/integrations/apple-units-schema.ts`,
  `formatElapsed` → `nutrition/fasting-format.ts`, `PLAN_MEALS` → `nutrition/plan-meals.ts`, etiquetas del ciclo → `health/cycle-labels.ts`,
  `METRIC_LABEL/UNIT` → `recovery/health-sync-labels.ts`, `clampPhase`/`painAllows` → `recovery/return-phase.ts`. [Seguro] ningún componente
  de cliente validaba en el navegador.
- **Antes → después:** [Seguro] el trozo de 110 KB (zod) desaparece de las cuatro páginas (sigue donde se usa de verdad, p. ej. `/goals`).
  JS descargado: «Hoy» 264 → 229 KB por la red (840 → 722 descomprimidos), `/training` 250 → 218 (792 → 681), `/recovery` 253 → 217
  (802 → 681), `/nutrition` 267 → 235 (852 → 740); un fichero menos en cada una. JS propio de la página: 215 → 98, 167 → 56, 177 → 56,
  227 → 115 KB.
- **Tiempo:** [Seguro] sin cambio medible en este contenedor, ni con la CPU sin limitar (tabla) ni limitada ×4 (medida aparte, carga con caché
  vacía, mediana de 9: «Hoy» 493–536 ms antes frente a 465–588 ms después en dos y tres ejecuciones; el ruido es mayor que la diferencia).
  [Suponiendo] el ahorro real son ~32–35 KB por la red en la primera visita de cada página, que en móvil con mala cobertura sí se notaría.
- **Vigilado:** `src/test/client-zod.test.ts` recorre desde las cuatro páginas los componentes `"use client"` y falla si alguno alcanza `zod` por
  imports de valor (probado: reintroducir `PLAN_MEALS` desde `planning.ts` lo hace fallar con la cadena completa).

### No tocados
- **Punto 3 (prefetch y lecturas de `User`):** no se tocó en AT13; la usuaria eligió la opción B y se hizo después: ver «AT13b».
- **Punto 4 (HTML de `/training`, 155–156 KB):** [Seguro] la hipótesis de AT12 no se sostiene: la carga RSC (~70 KB) es marcado de componentes
  de servidor (enlaces, tarjetas, `<details>`), no datos de la lista duplicados; solo los `className` suman ~27 KB y el bloque más grande
  (la lista de sesiones) son ~4,5 KB. No hay `select` ni carga diferida que lo reduzca sin rediseñar la página.
- **Punto 5 (tiempo fijo de cliente):** depende del punto 2; ver «Tiempo» del cambio 2.
- **Índices:** [Seguro] ninguno. El tiempo en BD de las cuatro rutas sigue ≤ 11 ms por visita: no hay consulta lenta que lo pida.

## AT13b · Prefetch sin lecturas de `User` (punto 3, decidido con la usuaria)
**Causa confirmada** [Seguro]: una petición de prefetch aislada (cabeceras reales `rsc`, `next-router-prefetch`, `next-router-segment-prefetch`
capturadas del navegador) hace **una sola sentencia, `User`**, y ninguna del layout: es la consulta de revocación de la callback `jwt`, que
corría en el proxy en cada petición.

**Qué:** el proxy usa `src/auth-proxy.ts` (misma configuración de sesión, `src/auth.config.ts`), que **solo comprueba la firma y la caducidad
del token**, sin base de datos. La revocación (versión de sesión, suspensión, cuenta borrada) se sigue comprobando donde se pinta o se lee
algo: el layout de `(app)` (`pageUser`, antes de cualquier `return`), cada página y cada API (`requireUser`; el proxy nunca cubrió `/api`).
La redirección «con sesión no se ve /login, /register ni /reset» pasa del proxy al layout de `(auth)` con la comprobación completa: en el
proxy, sin BD, un token revocado haría un bucle `/login` ↔ `/`.

**Coste de seguridad** [Probable]: un token revocado pero bien firmado pasa el proxy y llega al layout, que lo manda a `/login` sin pintar nada
privado (las dos páginas de `(app)` que no llaman a `pageUser` son `/about`, estática, y `/recovery/body`, que solo redirige; el layout se
ejecuta igual). Se pierde el `callbackUrl` en ese caso concreto (tras revocar, al volver a entrar se va a «Hoy»). Vigilado por
`src/test/proxy-auth.test.ts` (el proxy no alcanza Prisma ni `auth.ts`; la redirección vive en el layout) y por la suite nueva **`e2e:sesion`**
(sin cookie → `/login?callbackUrl`; con sesión /login, /register y /reset → «Hoy»; tras «cerrar todas las sesiones» desde otro dispositivo y
tras suspender: página privada → `/login` sin bucle (≤ 3 redirecciones) y sin el dato sintético, `/login` visible, API 401; volver a entrar
funciona; el prefetch responde 200). Además en verde: `e2e`, `e2e:v14`, `e2e:v16`, `e2e:v19` (suspender expulsa), `e2e:v24b`, `e2e:v25d`,
`e2e:v25e`, `e2e:v30d` (2FA de staff), `e2e:v30g`, `e2e:v30h`, `e2e:hoy-atleta`, `e2e:a11y`, `e2e:security`; vitest 2785/2785.

**Antes → después** (antes = medida final de AT13; mismo script, mismo contenedor; «pasada 1 / pasada 2»):

| Ruta | Lecturas de `User` en la visita | Consultas visita | Consultas SSR | Peticiones al servidor | TTFB (ms) |
|---|---|---|---|---|---|
| «Hoy» (`/`) | 35 → **5** | 172 / 169 → **142 / 142** | 99 / 96 → 98 / 95 | 31 → 31 | 54 / 50 → 54 / 46 |
| `/training` | 46 → **2** | 85 / 88 → **41 / 41** | 40 / 37 → 39 / 36 | 46 → 50 / 46 | 43 / 44 → 44 / 42 |
| `/recovery` | 29 → **2** | 54 / 56 → **27 / 27** | 23 / 20 → 19 / 19 | 29 → 29 | 33 / 30 → 30 / 28 |
| `/nutrition` | 15 → **2** | 59 / 56 → **45 / 45** | 38 / 38 → 40 / 37 | 15 → 15 | 41 / 39 → 40 / 34 |

- [Seguro] Las lecturas de `User` en una visita completa bajan un 86–96 % y las consultas totales de la visita, entre un 17 % («Hoy») y un
  52 % (`/training`). En el SSR solo cae una lectura (la del proxy); las demás diferencias de ±3 son las de siempre entre pasadas.
- [Seguro] **El nº de peticiones no cambia**: el prefetch sigue igual (no se tocó `<Link>`); lo que desaparece es su consulta. El 50 de
  `/training` en la pasada 1 es variación del propio prefetch (46 en la pasada 2).
- [Seguro] Tiempos dentro del ruido del contenedor (los ⚠ de esta medida van en las dos direcciones entre pasadas: TTFB de «Hoy» 54 vs 46).
  [Suponiendo] en el servidor real son ~40 consultas menos por visita a `/training` compitiendo por el pool de 5 conexiones mientras la
  página se hidrata; no lo he podido medir allí.
