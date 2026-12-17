# Formato del plan en JSON (`atlenza-plan`, versión 1)

Un mesociclo entero en un fichero `.json` que se sube en **Planificación → Importar plan** (o en la ficha de una atleta,
con permiso de planificar). Entra por el mismo camino que el PDF y el Word: **vista previa → Importar**. El fichero no se
guarda; solo se queda el plan ordenado por días. Lee y valida `src/lib/planning/plan-import/json.ts` (zod).
El repositorio es público: los ejemplos son **sintéticos**; tu plan real va en `private/` (ignorado por git), nunca al repo.

## Estructura
```json
{
  "format": "atlenza-plan",
  "version": 1,
  "mesociclo": { "codigo": "J1", "nombre": "…", "inicio": "AAAA-MM-DD", "fin": "AAAA-MM-DD", "version": "1", "notas": [], "anexos": [] },
  "semanas": [ { "numero": 1, "titulo": "…", "inicio": "…", "fin": "…", "texto": "…", "vfc": false, "dias": [ … ] } ]
}
```
- `format` y `version` (del **formato**, hoy `1`) son obligatorios y exactos. Otro valor se rechaza entero.
- `notice` y `exportedAt` (texto) se admiten y se ignoran (los pone la exportación de la semana, AT10).
- `parcial` (opcional, AT10): `{ "desde": "AAAA-MM-DD", "hasta": "AAAA-MM-DD" }`. El fichero trae **solo** esos días: al
  importarlo, los días del bloque fuera del rango **no se retiran**, las semanas que no vienen se conservan, y sin
  `notas`/`anexos` se conservan los guardados (también las versiones A/B y la opción elegida). Todos los días tienen que
  caer dentro del rango. Es lo que genera **Entrenamiento → Exportar la semana → JSON**.
- `registro` (opcional, AT10): lo hecho de la semana exportada (sesiones, lanzamientos, avisos y, solo si se pidió, salud).
  **Se ignora al importar**: no es plan.
- **Cualquier clave desconocida es un error, en cualquier nivel** (así una errata como `pctRM` no pierde la carga en silencio).
- Máximo 2 MB, 60 semanas, 14 días por semana, 400 días, 30 bloques por día y 60 filas por tabla.

### `mesociclo`
| Campo | Tipo | Notas |
|---|---|---|
| `codigo` | texto `[A-Za-z0-9][A-Za-z0-9_-]{0,15}` | Identifica el bloque: **el mismo código = otra versión del mismo bloque** (también si antes vino en PDF o Word) |
| `nombre` | texto ≤ 120 | La fase sale del nombre como en el PDF («Acumulación…», «Taper…») |
| `inicio`, `fin` | fecha `AAAA-MM-DD` | `fin` ≥ `inicio` |
| `version` | texto ≤ 40 o entero | Versión **del plan** (se guarda en `PlanMeso.version`). Súbela cada vez que cambies el plan |
| `notas`, `anexos` | `[{ "titulo"?, "texto" }]` (≤ 40) | Introducción y anexos del bloque (texto) |

### `semanas[]`
| Campo | Tipo | Notas |
|---|---|---|
| `numero` | entero 1–60 | Único en el fichero; el código del día es `S<numero>` |
| `titulo` | texto ≤ 120, opcional | Por defecto «Semana N» |
| `inicio`, `fin` | fechas, opcionales | Los dos o ninguno; sin ellas se toman del primer y último día |
| `texto` | texto ≤ 4000, opcional | Nota de la semana |
| `vfc` | sí/no, opcional | Semana con control de VFC (como «VFC» en el PDF) |
| `dias` | lista de días | |

### `dias[]`
| Campo | Tipo | Notas |
|---|---|---|
| `fecha` | `AAAA-MM-DD` | Dentro del mesociclo y, si la semana tiene fechas, dentro de la semana |
| `titulo` | texto ≤ 160 | |
| `tipo` | `fuerza` \| `tecnica` \| `pista` \| `mixta` | Tipo de la sesión planificada |
| `duracionMin` | entero 1–600, opcional | |
| `competicion` | sí/no, opcional | Crea la competición en el calendario |
| `topeLanzamientos` | entero 1–1000, opcional | Tope de lanzamientos de la sesión: se muestra como primer bloque («Tope de lanzamientos»). **Solo informa**: no crea una regla ni avisa por sí solo (los avisos de tope siguen siendo las reglas de AT3 o el escalón de AT2) |
| `bloques` | lista (≥ 1) | En orden |

Varios días con la misma fecha son sesiones distintas (por orden en el fichero).

### `bloques[]`
- `{ "tipo": "texto", "titulo"?: "…", "texto": "…" }`
- `{ "tipo": "porque", "texto": "…" }` — el «Por qué» del día.
- `{ "tipo": "tabla", "filas": [ … ] }` — ejercicios:

| Campo de la fila | Tipo | Notas |
|---|---|---|
| `ejercicio` | texto ≤ 120 | Se enlaza con la tabla de RM y el catálogo como en el PDF |
| `series` | entero 1–20, opcional | |
| `reps` | entero 1–100 o texto ≤ 40 («30 s», «al máximo»), opcional | Sin número no se precarga en el formulario |
| `pctRm` | número > 0 y ≤ 120, opcional | **%RM**: los kg se calculan con **tu RM actual** al mostrar (`loadToKg`, con tu escalón y tu redondeo) |
| `kg` | número 0–1000, opcional | Carga fija en kg |
| `carga` | texto ≤ 40, opcional | Carga escrita tal cual cuando no es %RM ni kg («RPE 8», «75%»); la usa la exportación para no perder nada. **`pctRm`, `kg` y `carga`: solo uno por fila** |
| `rir` | entero 0–10 o texto ≤ 10 («1-2»), opcional | |
| `descanso` | texto ≤ 40, opcional | |
| `como` | texto ≤ 500, opcional | Indicaciones |
| `rampa` | sí/no, opcional | Series de aproximación: no cuentan y usan la RM del ejercicio siguiente |

## Exportar la semana (AT10) y volver a importarla
`GET /api/training/week/export?week=AAAA-MM-DD&format=json` (o el botón en Entrenamiento) devuelve este mismo formato con
`parcial` = lunes–domingo de esa semana, `notice` (pie de autoría), `exportedAt` y `registro`. Antes de dar el fichero, la
exportación lo pasa por este mismo importador y compara día a día con lo guardado: lo que no vuelve igual se lista en
`registro.plan.perdidas` (vacío = **ida y vuelta sin pérdidas**). Reimportarlo sin tocar nada da «Nada nuevo que
importar»; si cambias algo, sube `mesociclo.version` y solo cambia esa semana.
- Un bloque con versiones A/B no se exporta como plan (el formato no las admite): el JSON trae solo `registro` y el motivo.
- Una semana sin días del plan da `{"format": "atlenza-semana", "version": 1, …, "registro"}` (no se puede importar como plan).
- Si la semana mezcla dos bloques, va el de más días; el otro se nombra en `registro.plan.otrosBloques` (pide `&meso=CÓDIGO`).
- Un bloque que vino de PDF guarda otra clave por día: al reimportar su JSON esos días se sustituyen (mismo contenido;
  `registro.plan.sustituyeDias = true`). Los de Word o JSON conservan la clave.

## Errores
Un fichero no válido **no se importa** y se lista con un error por campo y su ruta, por ejemplo:
`semanas[1].dias[0].bloques[0].filas[2]: clave desconocida «pctRM»`, `semanas[0].dias[3].fecha: fuera de su semana (…)`,
`semanas[2].dias[0].titulo: falta este campo`. Se enseñan hasta 20.

## Importar y reimportar
- **Vista previa** (no escribe nada): días nuevos, que cambian, iguales, ya hechos y que se retiran (por la **huella** de cada
  día), la versión guardada → la nueva, los **kg calculados con tu RM actual** en los días nuevos o que cambian, **qué kg
  suben o bajan** respecto a la versión guardada (mismo cálculo con la RM actual) y los ejercicios con %RM que no tienen RM.
- **La misma versión otra vez no cambia nada** («Nada nuevo que importar»). Si cambian días sin subir `version`, se avisa.
- **Una versión nueva solo toca lo planificado**: las sesiones ya hechas u omitidas no se tocan (como con el PDF).
- La clave de cada día es `código|-|fecha|orden`: cambiar la fecha de un día es retirar uno y crear otro.
- Sin versiones A/B ni días relativos a una competición (D−5…D): eso sigue siendo solo del PDF.

## Ejemplo (sintético)
Fixtures completos: `src/lib/planning/plan-import/__fixtures__/plan-sintetico-v1.json` y `…-v2.json`.
```json
{
  "format": "atlenza-plan",
  "version": 1,
  "mesociclo": { "codigo": "J1", "nombre": "Acumulación sintética", "inicio": "2027-01-04", "fin": "2027-01-17", "version": "1" },
  "semanas": [
    {
      "numero": 1,
      "titulo": "Entrada",
      "inicio": "2027-01-04",
      "fin": "2027-01-10",
      "dias": [
        {
          "fecha": "2027-01-04",
          "titulo": "Fuerza A",
          "tipo": "fuerza",
          "duracionMin": 60,
          "bloques": [
            {
              "tipo": "tabla",
              "filas": [
                { "ejercicio": "Sentadilla", "series": 2, "reps": 5, "pctRm": 50, "rampa": true },
                { "ejercicio": "Sentadilla", "series": 3, "reps": 5, "pctRm": 75, "rir": 2, "descanso": "3 min" },
                { "ejercicio": "Remo con barra", "series": 3, "reps": 8, "kg": 40 }
              ]
            }
          ]
        },
        { "fecha": "2027-01-06", "titulo": "Técnica", "tipo": "tecnica", "topeLanzamientos": 30, "bloques": [{ "tipo": "texto", "texto": "Lanzamientos completos." }] }
      ]
    }
  ]
}
```
