# Rendimiento v3.12 · entrada de entrenadora en «Hoy» (E8)

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

Criterio: la entrada desde «Hoy» no puede empeorar el «Hoy» de la atleta. Mismo método que AT12/AT13 (`docs/rendimiento-v3-10.md`): `scripts/dev/perf.mts`
con datos sintéticos a 390 px, builds de «antes» (`main` en v3.11.0) y «después» (E6 + E8) servidos a la vez en el mismo contenedor y medidos por turnos.
`PERF_RUNS=10 PERF_COLD=3`; `PERF_ROLE=COACH` (nuevo) mide la cuenta de entrenadora. Cada celda es «pasada 1 / pasada 2».

| «Hoy» de… | | Consultas SSR | Consultas visita | Peticiones | JS (KB) | HTML (KB) | TTFB (ms) | load (ms) |
|---|---|---|---|---|---|---|---|---|
| atleta | antes | 95 / 95 | 139 / 145 | 31 / 31 | 723 | 97 | 43 / 37 | 107 / 103 |
| atleta | después | — / 95 | — / 145 | — / 31 | 723 | 97 | — / 39 | — / 102 |
| entrenadora | antes | 99 / 96 | 148 / 151 | 33 / 33 | 723 | 98 | 40 / 41 | 106 / 105 |
| entrenadora | después | 96 / 96 | 148 / 148 | 33 / 33 | 723 | 99 | 54 / 41 | 131 / 107 |

- [Seguro] Ni la atleta ni la entrenadora hacen una consulta o una petición más: la entrada es un enlace sin cifras y con `prefetch={false}`. El panel se consulta en `/coach/athletes`.
- [Seguro] La pasada 1 de «atleta · después» no se midió (el servidor estaba parado); no se rellena. La de «entrenadora · después» coincidió con el final de otra tarea: sus tiempos no valen para comparar, los recuentos sí.
- [Probable] Las diferencias de 3–6 consultas por visita son ruido de los prefetch, el mismo que describe AT12.
- [Seguro] Contenedor ≠ servidor real: los tiempos son orientativos.
