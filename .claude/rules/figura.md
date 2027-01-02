---
paths:
  - "src/lib/figure/**"
  - "src/components/figure/**"
  - "public/figure/**"
  - "scripts/figure/**"
  - "scripts/exercises/**"
  - "prisma/catalog/**"
  - "src/components/training/exercise-picker.tsx"
  - "src/components/training/barbell-view.tsx"
  - "src/components/training/plates-panel.tsx"
  - "src/lib/training/barbell.ts"
  - "src/lib/training/exercise-*.ts"
---

# Figura 3D, catálogo de ejercicios y barra con discos

- **Ficheros (v3.29 F1):** `public/figure/*.glb` y `src/lib/figure/rig.generated.ts` salen de `scripts/figure/build-figure.mts` (baja `human-muscle-rig` 1.2.0, comprueba el sha256 y convierte); **no se editan a mano**. Sin Meshopt (necesita WebAssembly y la CSP lo bloquea: **no relajar la CSP**) y sin textura incrustada (se cargaría por `blob:`): se pinta con una `DataTexture`. El nombre lleva la huella del contenido, se sirve `immutable` y Next lo manda con gzip. El modelo ligero no existe en la 2.0 del proyecto original.
- **Créditos CC BY 4.0** en «Acerca de», `NOTICE` y `scripts/third-party-notices.mjs`: no quitar.
- **three solo se importa desde `lib/figure/engine.ts`, en diferido** (`stage.ts`): nunca desde una página ni un componente que se cargue con ella. Nada de `@react-three/*`.
- **Dibuja solo al cambiar algo** (`invalidate`), nunca en bucle salvo con un movimiento en marcha, y **un contexto WebGL por página** (`stage.ts`): la última figura que lo pide se lo queda y las demás enseñan `fallback` con «Ver en 3D». Al salir se libera (`forceContextLoss`).
- **Pintar** = `FigurePaint` (`[id con lado, color]`, manda el primero): `palette.ts` resuelve los parches (músculo profundo que asoma bajo otro) y las fascias. Un color nunca va solo: siempre leyenda y lista en texto.
- **`BodyFigure` siempre lleva `fallback`** (silueta 2D), que es lo que se ve al cargar, sin WebGL o con error. El lado es el de la persona, no el de quien mira.
- `/figure/` está fuera del proxy (`matcher`) y en la caché estática de `sw.js`: ahí solo van ficheros públicos.
- **Músculos (v3.29 F2):** la única tabla grupo → estructuras es `lib/figure/muscles.ts` (`MUSCLE_STRUCTURES`, sin estructuras repetidas entre grupos); principales en rojo y secundarios en naranja (`ROLE_RGB`). `MuscleFigure` (figura + leyenda + lista) y `SessionMuscles` (lista a la vista, figura plegada que se monta al abrir). Ejercicio sin grupo: se dice, no se adivina.
- **`figure-canvas` se importa a mano en un efecto, no con `next/dynamic`:** sin red el trozo puede faltar y el error tumbaría el registro de fuerza (`e2e:musculos`).
- **Carga (v3.29 F3):** `lib/training/muscle-load.ts` (puro) sobre `weekly-sets`: color = número de series, nunca activación, fatiga ni riesgo; «cuerpo entero» no se reparte. `MuscleLoad` va en `weekly-sets-card.tsx` (solo Rendimiento), no en `weekly-sets.tsx`, que lo carga también el registro.
- **Molestias (v3.29 F3, salud):** zona ↔ estructuras y articulaciones en `lib/figure/pain-map.ts`; marcadores y toque en la articulación por el hueso del esqueleto (`joints.ts`, `engine.pickJoint`). `PainFigure` conserva la silueta `BodyMap` (teclado, lector de pantalla, sin WebGL). Todo `lib/figure/**` está en `FORBIDDEN`: la IA no lo importa.
- La figura no se baja hasta que está cerca de verse (`IntersectionObserver` en `BodyFigure`).
- **Catálogo (v3.29 F4):** `prisma/catalog/exercises.json` lo genera `scripts/exercises/build-catalog.mts` (comprueba el sha256 del origen; no editar a mano: los cambios van en `overrides.ts`). Lo importa el `seed` con `importCatalog`: idempotente, sin consultas por ejercicio. `catalogKey` (`mk:<id>`) es la clave estable y no se cambia. **Nunca** `videos/`, `images/` ni `previews/` del origen. Una equivalencia nueva va en `SAME_AS` (`base.ts`), revisada a mano; ante la duda, no se une. `primaryDetail`/`secondaryDetail` (`lib/training/muscle-units.ts`) solo pintan la figura: las series semanales siguen con `MuscleGroup`. Equipo: `lib/training/exercise-equipment.ts` (`equipment.ts` es el material, otra cosa). `loadType` BARBELL solo con barra recta y discos por lado.
- **Elegir ejercicio (v3.29 F5):** siempre con `ExercisePicker` + `useExercises(picker)`, y en la página `pickerContext(userId, ids)` (`lib/training/exercise-picker-service.ts`): propios, usados y los `ids` ya presentes. **Nunca un `<select>` ni el catálogo entero en la página.** El catálogo va por `/api/training/exercises/catalog` (solo globales: nada de la cuenta) y se guarda en la caché `atlenza-exercises` por versión; el SW no la borra. Búsqueda pura en `lib/training/exercise-search.ts`. Los nombres llegan a 78 letras: que se partan, no que se corten.
- **Barra con discos (v3.29 F6):** dibujo en `BarbellView` (solo SVG; medidas y cambios en `lib/training/barbell.ts`) y siempre con su texto a través de `BarbellLoad`/`BarbellLoads` (`plates-panel.tsx`). `set={null}` = discos de ejemplo, que se rotulan. Nunca se redondea en silencio: si no sale, las dos opciones más cercanas. Las claves de los discos (`20-1`) hacen que solo se muevan los que cambian: no usar el índice. Solo con `loadType` BARBELL y nunca `perHand`; en RM y plan, `rmContext().isBarbell(nombre)`. `PlanDayView` sin `plates` no dibuja nada (pantallas de la entrenadora).
- **Movimiento (v3.29 F7):** ejercicio → clip en `lib/figure/motions.ts`, por `catalogKey` y a mano: solo si es **ese mismo** movimiento (misma carga, mismo apoyo); nunca por parecido. Cada clip es un `-move-` aparte (solo huesos, 50–105 KB) que se baja al pulsar; nunca empieza solo. El bucle va a 30 fps y se corta fuera de la vista y al parar (`engine.setMotion`). Un clip nuevo: `MOTIONS` en `build-figure.mts` + `MotionId` + la tabla.
