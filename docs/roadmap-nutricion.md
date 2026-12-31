# Roadmap · Nutrición completa (bloques NC0–NC14)

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> Plan del 01/12/2026, pedido por la usuaria: llevar a Atlenza el conjunto de funciones de un registro nutricional
> completo (lista de referencia: una app comercial de nutrición, planes gratuito, de pago y profesional).
> **No se copia la marca, los nombres de funciones ni el aspecto de esa app**: en la interfaz, los nombres son propios
> (nada de «Oracle», «Crono Coach», «Gold» ni parecidos). Cada sesión nueva lee este fichero, `docs/estado.md` y `CLAUDE.md`.

## Decisiones de la usuaria (01/12/2026)
| # | Decisión |
|---|---|
| D1 | **Base de alimentos = OpenFoodFacts (productos con código de barras) + CIQUAL + USDA FoodData Central (alimentos genéricos con análisis de laboratorio)**, a condición de que sean gratis (corregida el 01/12/2026: la usuaria primero dijo «solo OFF» y luego aceptó estas dos por ser gratuitas). CIQUAL: Licencia Abierta Etalab 2.0, hay que citar «ANSES-CIQUAL» y la fecha de la tabla. USDA FDC: dominio público (CC0). **Ningún coste:** descarga en bloque oficial, sin claves de pago. **BEDCA, no** (condiciones de reutilización poco claras). Solo lo que viene de CIQUAL o USDA se marca como «datos de laboratorio»; OFF y los alimentos propios nunca. Absorción de calcio: sigue sin ser viable (no hay oxalato ni fitato sistemáticos). |
| D2 | **Recetas «importadas»: se pega el texto y la IA local hace un borrador.** No se descarga ninguna URL; la regla «nunca scraping» se mantiene. |
| D3 | Servidor en **v3.2.0** (dato de la usuaria, 01/12/2026). Se empieza con nutrición; E5–E11 de la Suite de entrenadora van después de la Tanda 2. **[Suponiendo]** la respuesta no fijaba el orden; corregir aquí si no era eso. |
| D4 | **Pro: rol nutricionista, planes de comida a clientas, alérgenos y notas. Sin chat.** |

## Decisiones de diseño (de Claude; cambiar aquí si la usuaria dice otra cosa)
- **Nutrientes ampliados:** catálogo en código (`lib/nutrition/nutrients.ts`: clave, nombre, unidad, grupo, clave de OFF y referencia EFSA por sexo, mín/máx) + `FoodProduct.nutrients` y `Macros.nutrients` (JSON por 100 g y foto de la toma). Las columnas actuales (hierro, calcio, etc.) se mantienen por compatibilidad: la lectura va por un único ayudante que combina ambas fuentes. El catálogo cubre la unión de OFF, CIQUAL y USDA (del orden de 60–90 nutrientes); cada alimento solo muestra los que su fuente trae.
- **Hidratos netos:** en la UE la etiqueta **ya excluye la fibra** [Seguro]. Atlenza muestra «Hidratos (netos)» tal cual, más azúcar y fibra por separado. **Nunca resta la fibra a datos de OFF de la UE**; solo en alimentos propios con la casilla «la etiqueta incluye la fibra» (etiqueta de EE. UU.).
- **Hora de cada toma:** `Macros.eatenAt` (opcional). El día sigue siendo el de Madrid (`date`).
- **Puntuaciones:** deterministas y sin IA. Las de salud femenina y masculina usan **solo la dieta** y el sexo del perfil, **nunca** el ciclo ni la salud cifrada.
- **Biometría propia** (síntomas, alergias, análisis): **siempre salud cifrada** (como ISAK y salud de la mujer). No va a la IA, la entrenadora, el informe ni el `.ics`.
- **Series de Apple Salud** (pasos, FC, VFC, temperatura, glucosa, frecuencia respiratoria, SpO2): agregados por día y, para glucosa, también las muestras. **Solo los pasos pueden llegar a la IA**; el resto se trata como recuperación o salud y sigue las reglas de `RECOVERY` y `recovery-redact`. La temperatura puede revelar el ciclo: **no se cruza con él ni sale a nadie**.
- **CGM:** sin integración directa con fabricantes (exige ser socio de su API). La glucosa llega por Apple Salud (Atajo o `export.xml`).
- **Google Fit / Health Connect: fuera de alcance.** Health Connect solo existe en el dispositivo Android, sin API web, así que en una PWA no se puede leer.
- **HIPAA y API pública (Pro Plus): descartados.** Atlenza está en la UE (RGPD) y no ofrece una API a terceros.
- **Compartir alimentos y recetas:** solo **por copia** con quien ya tiene vínculo (profesional o club) o con otra usuaria mediante un enlace de un solo uso que caduca. Nunca catálogo público. [Suponiendo]
- **Rol nutricionista:** reutiliza la Suite de entrenadora (`CoachLink`/`OrgMember`) con un ámbito nuevo **`NUTRITION`** que nunca nace marcado y exige un consentimiento explícito, como `COACH_RECOVERY`. Los alérgenos son art. 9: cifrados y con consentimiento.

## Qué ya existe (no se rehace; solo se ajusta si un bloque lo toca)
Escáner de códigos de barras (OFF) · alimentos propios · recetas · agua (`HydrationLog`) · objetivos por día y macros por día de la semana (NE2) · gasto adaptativo con topes · foto de comida con IA local · plantillas de comida · lista de la compra · composición ISAK y medidas · sueño, VFC, FC en reposo y peso de Apple Salud · Strava y Apple Fitness · 2FA (staff) · impresión de plan y temporada · IA local (`LOCAL_AI_ONLY`).

## Mapa: punto de la lista → bloque
| Punto | Bloque | | Punto | Bloque |
|---|---|---|---|---|
| 1 base verificada | NC1B (CIQUAL + USDA) | | 21 2FA | NC0 (hecho: también al cambiar el email) |
| 2 micros | NC1 + NC4 | | 22 privacidad | ya existe (política) |
| 3 netos y azúcar | NC1 | | 29 foto | NC11 (mejora: ingredientes no visibles) |
| 4 escáner + etiqueta | ya existe + NC3 (foto de la etiqueta) | | 30 asesor | NC11 |
| 5 copiar y multiselección | NC2 | | 31 gráficos propios | NC5 |
| 6 alimentos propios | ya existe + NC3 (todos los nutrientes) | | 32 puntuaciones | NC6 (sin absorción de calcio) |
| 7 recetas | ya existe | | 33 importar receta | NC3 (texto pegado, D2) |
| 8 objetivos | ya existe + NC4 (micros) | | 34 recurrentes | NC7 |
| 9 agua | ya existe | | 35 macros por día | ya existe (NE2) |
| 10 ejercicio | ya existe | | 36 ayuno | NC7 |
| 11 biometría | ya existe + NC9 | | 37 buscador por nutriente | NC6 |
| 12 sueño en el diario | NC10 | | 38 biometría propia | NC9 |
| 13 pasos | NC10 | | 39 hora en la toma | NC1 + NC2 |
| 14 series Apple | NC10 | | 40 sugerencias | NC6 |
| 15 glucosa CGM | NC10 (vía Apple Salud) | | 41 compartir | NC12 |
| 16 informe 7 días | NC4 | | 42 PDF | NC11 |
| 17 sincronización | ya existe; Google fuera | | 43 historial completo | NC4 |
| 18 modos de dieta | NC8 (genéricos, sin dietas de marca) | | 44 IA | NC11 (solo IA local) |
| 19 menú «+» | NC2 | | 47–48 Pro | NC12–NC14 |
| 20 barreras de peso | NC8 | | 49 Pro Plus | descartado |

## Tandas y versiones (el número final lo decide la usuaria al cerrar)
**Cierre de v3.3 hecho (3.3.0, 01/12/2026: NE, NE2, E1–E3 y E4 parcial)**, así que la migración nueva es la de v3.4 (la crea NC1). El resto de E4 y E5–E11 pasaron a versiones siguientes; E5 y E9 ampliarán la migración de la versión en la que entren.

| Tanda | Bloques | Versión propuesta | Migración |
|---|---|---|---|
| 0 | NC0 parche 2FA al cambiar el email | parche de v3.3 | no |
| 1 · Cimientos del diario | NC1, NC1B, NC2, NC3 | v3.4 | `20271101080000_v3_4_features` (la crea NC1) |
| 2 · Análisis | NC4, NC10a, NC5, NE3, NC6 | v3.4 | NC4 no la toca (los objetivos van en `prefs.nutrientGoals`); NC10a crea aparte `20271115080000_v3_4_nc10a` |
| 3 · Hábitos | NC7, NC8 | v3.5 | `20271201080000_v3_5_features` (la crea NC7) |
| 4 · Biometría y Apple | NC9, NC10 | v3.5 | la amplían NC9 y NC10 |
| 5 · IA local y documentos | NC11 | v3.5 | no |
| 6 · Profesional | NC12, NC13, NC14 | v3.6 | `…_v3_6_features` (la crea NC12) |

Mínimo útil si hay que recortar: **NC1 → NC1B → NC2 → NC4 → NC10a → NE3 → NC7 → NC6** (diario completo, informe, báscula separada del ISAK, disponibilidad energética, recurrentes y ayuno, puntuaciones).

## Bloques
Para cada bloque: typecheck, lint, tests de lo tocado y su E2E (390 px). Commit y push. Actualizar `docs/estado.md`,
`CLAUDE.md` (regla fija si el bloque la crea), `doctor.sh` si hay rutas nuevas y la casilla de este fichero.

- [x] **NC0 · 2FA al cambiar el email (parche).** Si la cuenta tiene 2FA, `POST /api/account/email` pide también el código TOTP o una llave (passkey), además de la contraseña. Mensaje único si falla, sin decir qué parte falló. Test de integración y caso E2E.
- [x] **NC1 · Nutrientes ampliados, netos y hora (esquema; Opus).** Catálogo `nutrients.ts`; `FoodProduct.nutrients`, `Macros.nutrients`, `Macros.sugarsG`, `Macros.eatenAt`; mapeo desde los `nutriments` de OFF (también al re-sincronizar los ya guardados, sin pisar los propios); ayudante de lectura único; regla de netos de la UE; vista de micros que muestra todos los nutrientes con datos y dice «sin datos» (nunca 0) cuando falta. `lib/ai/**` no importa el catálogo de referencias por sexo si deriva de salud. E2E `e2e:nutrientes`.
- [x] **NC1B · Importar CIQUAL y USDA (datos de laboratorio).** Script idempotente `scripts/nutrition/import-reference.ts` que descarga los ficheros oficiales en bloque (CIQUAL y USDA Foundation + SR Legacy; nunca páginas web), los mapea al catálogo de NC1 y los guarda en `FoodProduct` con `source = ciqual|usda`, sin código de barras y sin dueña. **Los datos no se suben al repo** (solo un fixture mínimo para tests). Nombres en español: traducción única con la IA local, como borrador revisable y con el nombre original guardado; sin IA local, se queda el nombre original. Búsqueda: primero los genéricos de laboratorio, luego OFF. Atribución visible («Fuente: ANSES-CIQUAL <año>», «Fuente: USDA FoodData Central») en la ficha del alimento, en `/legal` y en `NOTICE`, y `third-party-notices` actualizado. Insignia «datos de laboratorio» solo para estas fuentes. Comando en `doctor.sh`/manual de despliegue para ejecutarlo en el servidor. E2E `e2e:referencia` (con el fixture).
- [x] **NC2 · Diario: multiselección, copiar/pegar, hora y menú «+».** Seleccionar varias tomas → copiar, mover a otra comida o día, o borrar (con deshacer). Copiar una comida o un día entero a otra fecha. Hora opcional por toma. Menú «+» único: alimento, escáner, foto, receta, agua, ejercicio, biometría y ayuno (los que existan). Funciona sin red con la bandeja (`clientKey`). E2E `e2e:diario`.
- [x] **NC3 · Alimentos propios completos, foto de la etiqueta y receta desde texto.** Formulario con todos los nutrientes del catálogo (plegados por grupo) y la casilla de fibra de EE. UU. Si el código no está en OFF: foto de la etiqueta → IA local → borrador revisable (nada se guarda sin aceptar; la foto no se guarda). Receta desde texto pegado → IA local → borrador con ingredientes enlazados a alimentos. Con `LOCAL_AI_ONLY` y la IA local apagada: 503 con mensaje claro y el formulario manual sigue. E2E `e2e:propios`.
- [x] **NC4 · Objetivos de micros, informe de 7 días e historial.** Objetivos por nutriente (por defecto EFSA por sexo; editables; mín./máx.). Informe de los últimos 7 días (media frente a objetivo, días sin registro excluidos y dichos). Cualquier rango de fechas en el historial. Determinista, sin IA. E2E `e2e:informe`.
- [x] **NC10a · Báscula (bioimpedancia) separada del ISAK.** La grasa y la masa magra de la báscula (Zepp → Apple Salud) se importan por el Atajo y `export.xml` solo a `RecoveryMetrics` (`leanMassKg`, `bodyCompSource = "APPLE_BIA"`; fracción → %, lb → kg, rangos 3–70 % y 20–150 kg; conflictos como el peso con `BODY_FAT_PCT`/`LEAN_MASS`); **nunca** a `BodyComposition` (solo ISAK). El basal (Cunningham) solo con el ISAK de ≤ 90 días; si no, Mifflin. Función compartida de masa libre de grasa (ISAK ≤ 90 días; si no, báscula «aproximada (bioimpedancia)») usada en la disponibilidad energética y lista para NE3. Gráfica: ISAK como puntos y báscula como media de 7 días con banda ±2 puntos. Oculto a la entrenadora y fuera de la IA, el informe y el `.ics`. Migración aparte `20271115080000_v3_4_nc10a`. E2E `e2e:bioimpedancia`.
- [x] **NC5 · Gráficos personalizados.** La usuaria elige series (macros, nutrientes, peso, sueño, pasos cuando existan) y rango. Tabla accesible equivalente (como en v3.0 T). Preferencia guardada en prefs. E2E `e2e:graficos`.
- [x] **NE3 · Disponibilidad energética, lo que queda hoy y desplazamientos.** Disponibilidad energética en Nutrición para cualquier sexo con la función compartida de NC10a: (comido − kcal netas de las sesiones) ÷ masa libre de grasa, por día y media de 7 días; umbrales configurables (por defecto 40 en hombres que entrenan y 45 en mujeres; < 30 = baja); solo para la dueña. «Lo que te queda hoy»: recalcula los macros que faltan; si la grasa va por encima, quita hidratos (10 g de grasa = 22,5 g de hidratos) sin bajar del mínimo del día (`macroFloors`) ni pasar la grasa del 35 % de las kcal; si no cabe, avisa. Desplazamiento en bici (tipo «desplazamiento» o factor de actividad por día; se elige y justifica en el plan). Sin doble conteo: en sesiones con kcal del reloj se resta la parte del factor de actividad de esos minutos. E2E `e2e:disponibilidad`.
- [x] **NC6 · Puntuaciones, buscador por nutriente y sugerencias.** Puntuaciones deterministas (cobertura de vitaminas, minerales y grasas, más una de salud femenina o masculina **solo con la dieta**) con su fórmula explicada. Buscador «alimentos ricos en X» sobre el catálogo local y los alimentos propios, por 100 g y por ración. Sugerencias: «te faltan X para el objetivo de hoy», tomadas de tus alimentos recientes primero. Nada de esto va a la IA. E2E `e2e:puntuaciones`.
- [x] **NC7 · Elementos recurrentes y ayuno.** Recurrentes: alimento, comida o receta cada día, ciertos días de la semana o cada N días. **Aparecen como borrador en el diario**: no cuentan hasta marcarlos (regla «nada se escribe sin confirmar»). Ayuno: empezar, parar, editar y programar; estado en «Hoy». Aviso de seguridad fijo, y **en menores de 18 no se ofrece el ayuno**. Crea la migración de v3.5. E2E `e2e:ayuno`.
- [x] **NC8 · Modos de dieta y barreras del objetivo de peso.** Plantillas genéricas (baja en hidratos, cetogénica, mediterránea, alta en proteína, vegetariana) que rellenan el `macroPlan` como borrador. Barreras al fijar el peso objetivo: IMC objetivo < 18,5 → bloqueado con explicación; ritmo > 1 % del peso por semana → bloqueado; menores de 18 → solo mantener (como `expenditure.ts`). Topes fijos, no umbrales personales. E2E `e2e:dietas`.
- [x] **NC9 · Biometría propia (cifrada).** Definiciones propias (nombre, unidad, tipo: número, sí/no o escala 0–10) y registros por día. **Cifrado como salud (art. 9)**, fuera de la IA, la entrenadora, el informe y el `.ics`; exportación solo con `sensitive=1`. Gráfico en NC5 solo para la dueña. E2E `e2e:biometria`.
- [x] **NC10 · Series de Apple Salud, pasos, glucosa y sueño en el diario.** Ampliar el Atajo y `export.xml` (mismo token, `dryRun`, unidades por `apple-units.ts`, día de Madrid): pasos, FC, VFC, temperatura, glucosa (mg/dL o mmol/L explícitos), frecuencia respiratoria, SpO2 y energía activa y basal diaria. Agregados diarios y muestras de glucosa. Gráfico de glucosa con rango del día. El sueño aparece en el diario del día y en el panel. Diagnóstico en `AppleDelivery` (solo recuentos). **La energía activa y basal de cada día se muestra al lado del factor de actividad del modelo, sin doble conteo con las sesiones y sin sustituirlo.** Solo los pasos pueden llegar a la IA. E2E `e2e:series`.
- [x] **NC11 · Asesor de nutrición, foto mejorada, IA local e informe PDF.** Consejos breves de reglas deterministas; la IA local solo redacta a partir de agregados sin salud cifrada ni recuperación sin ámbito. La foto sugiere ingredientes no visibles (aceite, salsas) como borrador. Análisis de tendencias con la IA local («últimas 4 semanas»). Informe PDF de nutrición (rango a elegir) para una profesional, con `AUTHORSHIP_NOTICE` y sin datos de la instalación. E2E `e2e:asesor`.
- [x] **NC12 · Rol nutricionista y compartir (Opus).** Ámbito `NUTRITION` (nunca nace marcado; consentimiento explícito) en el vínculo con una profesional: ve el diario, los objetivos y el informe, nunca la salud cifrada. Clasificar las rutas `[id]` nuevas en `route-isolation.int.test.ts`. Compartir alimentos y recetas por copia con quien tiene vínculo o mediante un enlace de un solo uso. Crea la migración de v3.6. E2E `e2e:nutricionista`.
- [x] **NC13 · Planes de comida a clientas.** La profesional crea un menú (días × comidas, con recetas y alimentos); la clienta lo recibe como **borrador** y lo acepta entero o por días hacia su `MealPlanEntry`. Sin IA obligatoria. Funciona con fichas gestionadas (E1) sin cuenta. E2E `e2e:menus`.
- [x] **NC14 · Alérgenos y notas.** Alergias e intolerancias de la clienta **cifradas**, visibles para la profesional solo con consentimiento; aviso al anotar o planificar un alimento cuyos `allergens_tags` de OFF coinciden. Notas privadas de la profesional sobre la clienta, invisibles para ella y que no se exportan a terceros. E2E `e2e:alergenos`.

## Prompts por bloque
Están en `docs/roadmap-nutricion-prompts.md` (uno por bloque, listos para pegar en una sesión nueva con `/model opus` y modo Plan).
