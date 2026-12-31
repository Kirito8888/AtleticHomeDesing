# Prompts · Nutrición completa (NC0–NC14, con NC10a y NE3)

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

Cómo lanzarlos: sesión nueva → modo Plan → `/model opus` → pegar el prompt → aprobar el plan → `/model sonnet` y modo Auto
(salvo NC1 y NC12, que se quedan en Opus de principio a fin: esquema y permisos). Un bloque por sesión (`docs/como-trabajar.md`).
Todos dan por hecho: verificación proporcional de `CLAUDE.md`, commit y push, y al acabar «actualiza estado.md, CLAUDE.md y
como-trabajar.md si les afecta, y marca la casilla del bloque en docs/roadmap-nutricion.md».

---

### Cierre de v3.3 (antes de NC1)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Cierre de la v3.3 (NE, NE2, E1–E4): todas las E2E, prueba de la migración 20271001080000_v3_3_features, Semgrep, licencias, CHANGELOG, guía, manual de migración, doctor.sh y PR. E5–E11 pasan a versiones siguientes (anótalo). El servidor ya está en v3.2.0: corrige estado.md donde diga v2.11.0. No me preguntes salvo bloqueo.
```

### NC0 · 2FA al cambiar el email (parche, Sonnet sin plan)
```
Lee CLAUDE.md y docs/roadmap-nutricion.md (NC0). Si la cuenta tiene 2FA, POST /api/account/email debe pedir también el código TOTP (o la llave) además de la contraseña; mensaje único si algo falla, sin decir qué. Test de integración + caso E2E en la suite de 2FA que ya exista. Commit y push.
```

### NC1 · Nutrientes ampliados, netos y hora (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC1. Crea la migración 20271101080000_v3_4_features (antes snapshot.sh). Decisiones ya tomadas en el roadmap: catálogo en código, nutrients Json en FoodProduct y Macros, columnas actuales intactas con un ayudante de lectura único, netos según la UE (nunca restar fibra a OFF), Macros.sugarsG y Macros.eatenAt. Al re-sincronizar con OFF no se pisan los alimentos propios. Donde falte el dato: «sin datos», nunca 0. Terminado = un producto OFF con vitaminas las muestra en /nutrition/micros y en la toma; uno sin ellas dice «sin datos»; azúcar y fibra visibles en el día. E2E nueva: e2e:nutrientes (390 px). No me preguntes salvo bloqueo.
```

### NC1B · Importar CIQUAL y USDA (Opus para el plan, Sonnet para implementar)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC1B. Script idempotente que descarga en bloque los ficheros oficiales de CIQUAL (Etalab 2.0) y USDA FoodData Central (Foundation + SR Legacy, CC0), los mapea al catálogo de NC1 y los guarda como FoodProduct source=ciqual|usda, sin dueña ni código. Nada de los datos va al repo: solo un fixture mínimo. Nombres en español con la IA local como borrador revisable (sin ella, el nombre original). En la búsqueda, primero los genéricos de laboratorio. Atribución en la ficha, /legal y NOTICE; licencias al día. Insignia «datos de laboratorio» solo para estas dos fuentes. Ningún coste ni clave de pago. E2E: e2e:referencia. No me preguntes salvo bloqueo.
```

### NC2 · Diario: multiselección, copiar/pegar, hora y menú «+»
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC2. Multiselección de tomas (copiar, mover de comida o día, borrar con deshacer), copiar una comida o un día entero a otra fecha, hora opcional por toma (eatenAt de NC1) y un único menú «+» con las entradas que ya existen. Sin red: va por la bandeja con clientKey (no romper v3.2 J). Terminado = en 390 px copio la cena de ayer a hoy en ≤ 3 toques y deshago un borrado múltiple. E2E: e2e:diario. No me preguntes salvo bloqueo.
```

### NC3 · Alimentos propios completos, foto de etiqueta y receta desde texto
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC3. Formulario de alimento propio con todos los nutrientes del catálogo (por grupos, plegado) y la casilla «la etiqueta incluye la fibra». Si el código de barras no está en OFF: foto de la etiqueta → IA local → borrador revisable (la foto no se guarda). Receta desde texto pegado → IA local → borrador con ingredientes enlazados; nunca se descarga una URL. Con LOCAL_AI_ONLY y la IA local apagada: 503 claro y el formulario manual sigue funcionando. E2E: e2e:propios (IA local simulada). No me preguntes salvo bloqueo.
```

### NC4 · Objetivos de micros, informe de 7 días e historial
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC4. Objetivos por nutriente (por defecto EFSA según el sexo; editables, mín./máx.; si hace falta esquema, amplía la migración de v3.4), informe de los últimos 7 días (media frente al objetivo, excluyendo y nombrando los días sin registro) e historial de cualquier rango de fechas. Todo determinista, sin IA y solo para la dueña. E2E: e2e:informe. No me preguntes salvo bloqueo.
```

### NC10a · Báscula (bioimpedancia) separada del ISAK (Opus para el plan)

```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC10a: separar de forma garantizada la composición corporal de la báscula (Zepp → Apple Salud, bioimpedancia) del ISAK. Migración aditiva nueva y aparte 20271115080000_v3_4_nc10a (antes snapshot.sh; no edites ninguna existente): RecoveryMetrics.leanMassKg y bodyCompSource ("MANUAL" | "APPLE_BIA"); HealthMetric + BODY_FAT_PCT y LEAN_MASS; healthSync guarda la última grasa y masa magra de Apple. Importador (Atajo y export.xml, mismo token y dryRun): HKQuantityTypeIdentifierBodyFatPercentage y HKQuantityTypeIdentifierLeanBodyMass, el último del día de Madrid; fracción ≤ 1 → ×100, rango 3-70 %; lb → kg, rango 20-150 kg; fuera de rango se descarta; conflictos si cambié el valor a mano; AppleDelivery solo recuentos. Regla fija: Apple y Zepp → solo RecoveryMetrics; la importación nunca llama a saveBodyComposition; BodyComposition = solo ISAK; la bioimpedancia nunca entra en el basal ni en la disponibilidad energética mientras haya un ISAK de ≤ 90 días. energyProfile: ISAK filtrado por source; sin ISAK de ≤ 90 días, Mifflin. Función compartida de masa libre de grasa (ISAK ≤ 90 días; si no, báscula marcada «aproximada (bioimpedancia)» con aviso) aplicada en women-service y lista para NE3. Gráfica: ISAK como puntos y báscula como media de 7 días con banda ±2 puntos y leyenda «bioimpedancia (báscula)», con tabla accesible; «Las 4 masas» solo ISAK. Campos nuevos ocultos a la entrenadora y fuera de la IA, el informe y el .ics. Tests (parser, BodyComposition sin filas nuevas, energyProfile, disponibilidad, conflicto, aislamiento) y E2E e2e:bioimpedancia (390 px, axe en claro, oscuro y .hc). No me preguntes salvo bloqueo.
```

### NC5 · Gráficos personalizados
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC5. Página de gráficos donde elijo series (macros, cualquier nutriente con datos, peso, sueño y lo que exista de biometría) y rango; con su tabla accesible equivalente (como v3.0 T) y la selección guardada en prefs. Lo cifrado solo se dibuja para la dueña. Antes de dibujar, carga la skill dataviz. E2E: e2e:graficos + axe en claro, oscuro y .hc. Respeta la regla de NC10a: la grasa y la masa magra de la báscula (bodyCompSource = "APPLE_BIA") van como serie propia con su banda de ±2 puntos y la leyenda «bioimpedancia (báscula)»; nunca se mezclan ni se unen con los puntos del ISAK. No me preguntes salvo bloqueo.
```

### NE3 · Disponibilidad energética, lo que queda hoy y desplazamientos

```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NE3 · Disponibilidad energética, lo que queda hoy y desplazamientos.
1) Disponibilidad energética en Nutrición para cualquier sexo, con la función compartida de NC10a (masa libre de grasa del ISAK de ≤ 90 días; si no, la de la báscula marcada como aproximada): (comido − kcal netas de las sesiones) ÷ masa libre de grasa, por día y media de 7 días; umbrales configurables (por defecto 40 en hombres que entrenan y 45 en mujeres; < 30 = baja). Solo para la dueña; fuera de la IA, la entrenadora, el informe y el .ics.
2) «Lo que te queda hoy»: con lo ya anotado, recalcula los macros que faltan; si la grasa va por encima, quita hidratos (cada 10 g de grasa = 22,5 g de hidratos), con los límites de hidratos ≥ el mínimo del día (macroFloors) y grasa ≤ 35 % de las kcal; si no cabe, avisa sin recortar por debajo del mínimo.
3) Desplazamiento en bici: tipo «desplazamiento» que no suma como sesión cuando ya está dentro del factor de actividad, o un factor de actividad distinto por día (bici o coche). Elige uno y justifícalo en el plan.
4) Doble conteo: en las sesiones con kcal del reloj, resta la parte del factor de actividad de esos minutos, como ya se resta el basal con Keytel.
Tests unitarios y E2E a 390 px (e2e:disponibilidad). Rama propia y PR. No despliegues. No me preguntes salvo bloqueo.
```

### NC6 · Puntuaciones, buscador por nutriente y sugerencias
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC6. Puntuaciones deterministas (vitaminas, minerales, grasas y una de salud femenina o masculina solo con la dieta y el sexo del perfil, nunca con el ciclo ni nada cifrado), cada una con su fórmula explicada en pantalla. Buscador «alimentos ricos en X» (catálogo local + propios, por 100 g y por ración). Sugerencias para cubrir lo que falta hoy, primero con alimentos recientes. Sin absorción de calcio (OFF no trae oxalato ni fitato). Nada va a la IA. E2E: e2e:puntuaciones. No me preguntes salvo bloqueo.
```

### NC7 · Elementos recurrentes y ayuno
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC7 y crea la migración 20271201080000_v3_5_features (antes snapshot.sh). Recurrentes (alimento, comida o receta: diario, ciertos días o cada N días) que salen como borrador en el diario y no cuentan hasta marcarlos. Ayuno: empezar, parar, editar y programar; estado en «Hoy»; aviso de seguridad fijo; a menores de 18 no se les ofrece. Día de Madrid en todo. E2E: e2e:ayuno. No me preguntes salvo bloqueo.
```

### NC8 · Modos de dieta y barreras del objetivo de peso
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC8. Plantillas genéricas de dieta (baja en hidratos, cetogénica, mediterránea, alta en proteína, vegetariana) que rellenan el macroPlan como borrador. Barreras al fijar el peso objetivo: IMC objetivo < 18,5 y ritmo > 1 % del peso a la semana, bloqueados con explicación; menores de 18, solo mantener. Son topes fijos de seguridad, junto a goalOffset de expenditure.ts. E2E: e2e:dietas. No me preguntes salvo bloqueo.
```

### NC9 · Biometría propia (cifrada)
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC9 (amplía la migración de v3.5). Marcadores propios (nombre, unidad, tipo número, sí/no o escala 0–10) y registros por día, cifrados como salud art. 9 con el mismo mecanismo que ISAK y salud de la mujer. Nunca a la IA, la entrenadora, el informe ni el .ics; exportación solo con sensitive=1; añade la regla a architecture.test.ts. Visibles en los gráficos de NC5 solo para la dueña. E2E: e2e:biometria. No me preguntes salvo bloqueo.
```

### NC10 · Series de Apple Salud, pasos, glucosa y sueño en el diario
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC10 (amplía la migración de v3.5). Atajo y export.xml (mismo token, dryRun, apple-units.ts, día de Madrid): pasos, FC, VFC SDNN, temperatura, glucosa (mg/dL o mmol/L explícitos, nunca adivinar), frecuencia respiratoria y SpO2. Agregados diarios más muestras de glucosa. Solo los pasos pueden llegar a la IA; el resto sigue las reglas de RECOVERY y la temperatura no se cruza con el ciclo. Gráfico de glucosa del día y sueño en el diario y el panel. AppleDelivery solo con recuentos. doctor.sh si hay rutas nuevas. E2E: e2e:series. Además: energía activa (HKQuantityTypeIdentifierActiveEnergyBurned) y basal (HKQuantityTypeIdentifierBasalEnergyBurned) como total de cada día (no solo dentro de los entrenos), sin contar dos veces la energía de las sesiones ya importadas. No sustituyen al gasto del modelo: se muestran al lado para contrastar el factor de actividad. No vuelvas a leer la grasa ni la masa magra: ya lo hace NC10a. No me preguntes salvo bloqueo.
```

### NC11 · Asesor de nutrición, foto mejorada, IA local e informe PDF
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC11. Consejos breves salidos de reglas deterministas; la IA local solo redacta sobre agregados, sin salud cifrada ni recuperación sin ámbito (recovery-redact). La foto de comida sugiere ingredientes no visibles como borrador. Análisis de tendencias de 4 semanas con la IA local (LOCAL_AI_ONLY). Informe PDF de nutrición por rango, para una profesional, con AUTHORSHIP_NOTICE y sin datos de la instalación (export-notice.test.ts). E2E: e2e:asesor. No me preguntes salvo bloqueo.
```

### NC12 · Rol nutricionista y compartir (Opus todo el bloque)
```
Lee docs/estado.md, CLAUDE.md, docs/roadmap-nutricion.md y docs/roadmap-entrenadora.md. Haz el Bloque NC12 y crea la migración de v3.6 (antes snapshot.sh). Ámbito NUTRITION en el vínculo profesional: nunca nace marcado y exige un consentimiento explícito como COACH_RECOVERY (sube TERMS_VERSION si cambia la política); la profesional ve diario, objetivos e informe, nunca la salud cifrada. Clasifica las rutas [id] nuevas en route-isolation.int.test.ts. Compartir alimentos y recetas solo por copia, con vínculo o con un enlace de un solo uso que caduca. Sin chat. Lo de otro club, 404. E2E: e2e:nutricionista. No me preguntes salvo bloqueo.
```

### NC13 · Planes de comida a clientas
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC13. La profesional (ámbito NUTRITION de NC12) crea un menú (días × comidas con recetas y alimentos); la clienta lo recibe como borrador y lo acepta entero o por días hacia MealPlanEntry. También con fichas gestionadas sin cuenta (notManaged donde toque). Sin IA obligatoria. E2E: e2e:menus. No me preguntes salvo bloqueo.
```

### NC14 · Alérgenos y notas
```
Lee docs/estado.md, CLAUDE.md y docs/roadmap-nutricion.md. Haz el Bloque NC14. Alergias e intolerancias de la clienta cifradas (art. 9), visibles para la profesional solo con consentimiento; aviso al anotar o planificar un alimento cuyos allergens_tags de OFF coinciden (en la clienta y en el menú de NC13). Notas privadas de la profesional sobre la clienta: invisibles para ella y fuera de cualquier exportación a terceros. E2E: e2e:alergenos. Si es el último bloque de la versión, prepara también el cierre. No me preguntes salvo bloqueo.
```
