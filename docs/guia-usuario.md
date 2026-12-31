# Atlenza — Guía de uso

Cómo se usa la app día a día, módulo a módulo. Para instalarla en un servidor, ver [`manual_docker_debian.md`](../manual_docker_debian.md); para saber cómo funciona por dentro, [`arquitectura.md`](arquitectura.md) y [`manual_backend.md`](../manual_backend.md).

**Navegación.** El menú se agrupa por lo que quieres hacer: **Entrenar** (Entreno, Plan, Objetivos), **Cuidarme** (Salud, Nutrición), **Organizarme** (Estudio, Finanzas), **Con otras personas** (Clubes) y **Configuración**. En el móvil, la barra inferior tiene **Inicio**, tres destinos y **Más** (el resto del menú); la lupa 🔍 abre la **búsqueda**. Los tres destinos salen de lo que más abres (si usas mucho Estudio o Finanzas, aparecen ahí) o los eliges tú en **Ajustes → Barra inferior (móvil)**; «Volver a la sugerida por el uso» deshace la elección. En el ordenador, todo está en la barra lateral. Con teclado, el elemento enfocado siempre se ve con un contorno y nunca queda debajo de las barras.

**La IA** no es una sección aparte: aparece donde trabaja, con la marca **IA** (en Entreno: «Pregunta a tus datos», «Coach de rendimiento», «Crear plan con IA»; en Plan: «Créalo con IA»; en Estudio: tutor, flashcards y resúmenes).

**Instalarla como app.** Ábrela por HTTPS, abre el menú del navegador y elige «Añadir a pantalla de inicio» (Safari: Compartir → Añadir a pantalla de inicio). Las notificaciones en iPhone solo funcionan así.

---

## Primeros pasos

1. **Ajustes → Perfil:** sexo, peso y disciplina.
2. **Ajustes → Umbrales fisiológicos:** FC máxima, FC de reposo, LTHR y ritmo umbral, cada uno con su fecha de inicio. Cada sesión se calcula con los umbrales vigentes ese día, así que actualizarlos no reescribe el pasado.
3. **Ajustes → Objetivo nutricional diario:** kcal y macros.
4. **Ajustes → Verificación en dos pasos:** actívala y guarda los 10 códigos de recuperación en tu gestor de contraseñas.
5. Si quieres, **Planificación → Importar plan** (ver abajo), o **Plan → Créalo con IA** si no tienes uno.
6. **Ajustes → Mis reglas:** revisa los umbrales de los avisos (vienen con valores genéricos).

## Inicio

- **Readiness:** cómo estás hoy (sueño, VFC, FC en reposo).
- **Forma (PMC):** fitness, fatiga y forma, con ACWR.
- **Hoy toca:** las sesiones del día; las planificadas (○) muestran su duración y te llevan al plan del día.
- **Próxima competición:** días que faltan.
- **Nutrición, finanzas y tareas:** resumen del día.
- **Aviso de lesión:** aparece si tienes una molestia activa y la carga sube.
- **Avisos de «Mis reglas»** (en ámbar): squeeze o talón por encima del umbral, codo, peso, VFC, tope de lanzamientos, vídeo contado y molestias anotadas al terminar una sesión. Son **pautas de prudencia, no diagnósticos**; «Ajustar mis reglas» lleva a los umbrales.
- **Versión suave:** si usas «Mi ciclo» y hoy marcaste síntomas (o es un día previsto con síntomas), te propone la versión suave de la sesión.
- La próxima competición enlaza al **modo competición**.
- **Hábitos:** marca cada hábito del día con un toque (🔥 = racha). «Editar hábitos» para añadir o archivar.
- **Avisos de salud** (si usas «Salud de la mujer») y **avisos de material** cuando toca reponer algo.
- **Estudio:** el próximo examen y si algún entreno cae ese día o la víspera.

## Entreno

- **Registrar una sesión** (botón **+ Sesión**):
  - **Fuerza:** busca el ejercicio, «Repetir serie» copia la anterior y arranca el **temporizador de descanso** (vibra y suena al terminar; la pantalla no se apaga mientras corre). Superseries, tipos de serie, discos y calentamiento: [Novedades de la v3.21](#novedades-de-la-v321-fuerza).
  - **Técnica:** cada intento con su marca, nulo y notas de carrera, bloqueo y suelta. En lanzamientos, **Vídeo contado**: de los revisados, cuántos con el codo estirado y con la cabeza estable.
  - **Pista:** distancia, tiempo, FC e intervalos.
- **Sesión mixta:** activa «Sesión mixta» y rellena cada pestaña (fuerza, técnica, pista): se guarda todo en una sesión.
- **Sensaciones al terminar:** «+ Añadir una molestia» → zona, lado y dolor (1–10). Si pasa de tu umbral, avisa en Inicio. La entrenadora no las ve.
- **Plantillas:** «Guardar como plantilla» en el formulario y, en una sesión nueva, toca la plantilla para precargarla.
- **Importar del reloj:** sube un `.fit`, `.gpx` o `.tcx` (Garmin, Coros, Polar, Suunto, Strava…). Verás una vista previa antes de guardar; si ya estaba importada, te avisa.
- **Semana L–D** (arriba): ✓ hecho · • pendiente · ! sin registrar · – saltado, y los lanzamientos de la semana frente a tu tope.
- **Próximos 7 días:** las sesiones planificadas que vienen. Debajo, el historial hasta hoy.
- **Mis RM:** tu tabla de RM con historial. «Importar del plan» lee el anexo de RM del plan importado. La **serie de test** calcula la RM nueva (carga × (1 + reps/30)) y solo propone cambiarla si varía más que tu umbral (5 % por defecto). **APRE** (3/6/10) te dice cuánto subir o bajar según las repeticiones de la serie 3.
- **Rendimiento:** PMC, **los 3 mejores por implemento** con su evolución, **marcas en competición con tus objetivos de temporada** (añádelos ahí mismo: «Mínima 55 m»…) y el **1RM estimado** por ejercicio.
- **Editar o borrar** desde el detalle de cada sesión. Al guardar, se recalculan las marcas y la carga.
- **Dictar la sesión** (en «+ Sesión», con la IA activada): di «sentadilla 3 por 5 a 90, RIR 2» y se rellena el formulario para que lo revises antes de guardar. El audio no sale del móvil; solo el texto.
- **Mover o duplicar** una sesión planificada desde su detalle: avisa si deja dos sesiones de lanzamiento demasiado juntas.
- **Planificado frente a hecho:** en una sesión que viene del plan, series, reps, kg y tonelaje pedidos frente a lo registrado.
- **VBT:** apunta la velocidad media (m/s) de cada serie; en «Mis RM» verás el perfil carga-velocidad y la RM estimada, y en la sesión, la pérdida de velocidad.
- **Técnica:** cada sesión muestra la consistencia (media, mejor, variación y % de nulos) y la dispersión de intentos; si pusiste tu pista en Ajustes, también el tiempo que hacía.
- **Tests físicos** (botón del cronómetro): 30 m, saltos, balón medicinal… o los tuyos, con mejor marca y gráfica.
- **Material** (botón de la caja): jabalinas, clavos y zapatillas con vida útil (usos o meses). Las jabalinas cuentan solas los lanzamientos registrados con su peso desde la compra; «+usos» para los que no apuntaste. Al 80 % te avisa y al 100 % pide reponer.

### Tests de salto: perfil F-V

**Perfil fuerza-velocidad** (**Entreno → Tests → Perfil F-V**)
1. Indica tu **peso corporal** (kg), la **fecha** y tu **hPO** (cm): el recorrido del impulso, es decir, la altura del trocánter de pie menos la que tiene en la posición de salida (rodillas a 90°). Se mide a mano.
2. Añade de **2 a 4 saltos SJ con cargas distintas** (kg añadidos y altura en cm). Si no tienes la altura, pulsa «Medir con vídeo» en esa carga: el medidor de salto rellena la altura y no guarda nada por su cuenta.
3. Con todo rellenado verás **F0, V0, potencia máxima (Pmax), pendiente, perfil óptimo y desequilibrio (FVimb)**. Pulsa guardar para añadirlo al **Histórico** de la página.
- Si el ajuste de las cargas es pobre (r² < 0,95) no da resultado: repite los saltos o cambia las cargas.
- El óptimo sigue el modelo de Samozino y no se ha contrastado con la tabla del artículo.
- Es un dato tuyo: **no se envía a la IA ni a tu entrenadora**.

## Planificación

- **Calendario del mes:** ✓ sesión hecha · ○ planificada · □ tarea que vence. Las barras de color son los ciclos (macro, meso, micro). Toca un día para ver su detalle.
- **+ Añadir:** ciclos de periodización y eventos (competición con prioridad A/B/C, test de 1RM, toma de marca, taper, descarga, examen…).
- **Tareas** con prioridad y fecha.
- **✎ examen** en el calendario y, al tocar el día, sus clases y exámenes.
- **Plan propio** («hazlo tú», debajo del calendario): nombre, inicio, semanas y días de la semana; luego edita cada día (título, duración y tabla de ejercicios), **duplica la semana** y **actívalo** como el plan con IA.
- **Versión para imprimir** en cada día del plan: tabla con los kg, para llevarla a la pista o guardarla en PDF.

### Importar tu planificación

Sirve para tener en Atlenza el plan de la temporada que tienes en PDF («M5 · Acumulación II · día a día», etc.).

1. **Planificación → botón de subir (Importar plan)**, arriba a la derecha.
2. Elige el **.zip** del plan, o varios PDF «día a día». Tarda unos segundos en leerlo.
3. **Revisa la vista previa:**
   - días, semanas y ejercicios de cada bloque, y sus competiciones;
   - qué es nuevo, qué cambia y qué no se toca;
   - los avisos (por ejemplo, una semana sin días).

   Los PDF que no son «día a día» (estructura de la temporada, auditoría) se listan como «no se importan»: es lo esperado.
4. **Importar N días.** Cada día de la versión activa pasa a tus entrenamientos como sesión **planificada**, con su tabla de ejercicios. Las competiciones van al calendario y los bloques y semanas aparecen como ciclos.

**Versiones del plan.** Algunos bloques tienen alternativas:

- **M9 y M10:** versión A (vengo del Campeonato de España de Invierno) o B (sin campeonato). Por defecto, B.
- **M12, M13 y M15:** el día en que compites (sábado o domingo).
- **M16:** «Si me clasifico» o el plan normal. «Si me clasifico» cuenta los días hacia atrás desde la competición (D−5…D), así que te pide la fecha.

En la tarjeta **Versiones del plan**, elige la opción y pulsa **Usar esta versión**: se crean las sesiones de esa versión y se retiran las planificadas de la otra. Lo que ya hiciste no se toca. «Ver sus N días» enseña los días de cualquier versión, también de las no activas, para compararlas antes de elegir.

**El plan del día** (desde Hoy toca, el calendario o Entreno):

- los apartados (calentamiento, control, horario…);
- una tarjeta por ejercicio, con series × reps, carga, RIR y descanso a la vista y «Cómo lo hago» desplegable;
- las rampas, en gris (no cuentan);
- «Por qué», plegado.

El nombre del bloque enlaza a **su página**: objetivos, reglas del bloque, semanas y **anexos** (tabla de RM, cálculos, referencias, vídeos).

**Cuando te llegue una versión nueva del plan**, súbela igual. Solo se actualiza lo que sigue pendiente; las sesiones que ya registraste como hechas se quedan como están. Los días que el plan nuevo ya no trae se retiran del calendario.

**Marcar una sesión como hecha:**

1. Abre la sesión planificada y pulsa **Registrar**.
2. Elige la pestaña (fuerza, técnica o pista) y anota lo que hiciste.
3. Desmarca «Guardar como planificada» y guarda.

El formulario llega **precargado desde el plan**: series, reps y kg calculados desde el %RM con tu tabla de RM. Si un ejercicio del plan no está en el catálogo, te avisa: elígelo una vez y se recuerda. En los días mixtos (gimnasio + jabalina), activa **Sesión mixta**.

**Los kg en el plan.** Con tu tabla de RM, cada carga en %RM muestra los kg (p. ej. «83 % · 95 kg»), redondeados al escalón de Mis reglas (2,5 kg por defecto) y «por mano» en mancuernas. La página del bloque muestra el **cumplimiento** por semana.

### Modo competición

En el calendario o en Inicio, toca una competición:

- **Cuenta atrás** (D−3, Día D…).
- **La bolsa:** checklist (la lista se edita y vale para todas las competiciones; lo marcado se queda en ese móvil).
- **Calentamiento cronometrado:** pon la hora de la prueba y cuenta hacia atrás bloque a bloque (movilidad, carrera, lanzamientos…), con vibración al cambiar. Los bloques se editan ahí mismo.
- **Hoja de intentos** (el día de la competición): marca, nulo y viento de los 6 intentos. «Guardar la competición» la registra como sesión técnica de competición, con su mejor marca.

### Calendario en el móvil (.ics)

**Ajustes → Calendario en el móvil → Crear enlace.** Pégalo en Google Calendar (en el ordenador: Otros calendarios → + → Desde URL) o ábrelo en el iPhone. Solo lleva títulos y fechas de tus sesiones y eventos: ni notas, ni marcas, ni datos de salud. Quien tenga el enlace ve esos títulos, así que no lo compartas; «Revocar» lo apaga y «Crear un enlace nuevo» invalida el anterior.

**Privacidad:** los PDF no se guardan en el servidor; se leen y se descartan, y solo se queda el plan ordenado. Entra en «Descargar mis datos» y se borra con la cuenta. **No subas tus PDF al repositorio de GitHub** (es público).

## Recuperación

- **Registro diario:** horas y calidad de sueño, VFC (rMSSD), FC en reposo, dolor muscular, estrés y ánimo. Con eso se calcula el **readiness** (0–100).
- **Control rápido** (desplegable): test squeeze y talón (0–10), salto en la pared (cm), % de grasa de la báscula y si notas el codo al lanzar. Hazlo el lunes (o el día que te toque): alimenta los avisos.
- **Molestias y lesiones:** zona, lado, intensidad y fecha. Mientras haya una activa, el panel avisa si la carga sube.
- **Mi ciclo** (solo si tu perfil es de mujer, y opcional): marca la regla y los síntomas del día con un toque, y en «Configurar» (luego «Mis ajustes del ciclo») la duración media, los días de regla y si usas anticonceptivo hormonal (entonces no se estiman fases, solo cuentan los síntomas). Con eso la app propone la **versión suave** los días con síntomas. Los datos se guardan **cifrados**, **no se envían a la IA** y **tu entrenadora no los ve**; «Borrar mis datos del ciclo» los elimina.
- **Bienestar y carga:** índice tipo Hooper (sueño, estrés, fatiga y agujetas), monotonía y strain de Foster y deuda de sueño de la semana, con aviso según tus umbrales.
- **Importar VFC y sueño (CSV):** de HRV4Training, Elite HRV, Garmin… Eliges las columnas una vez y se guarda el formato.
- **Vuelta tras lesión por fases:** en cada molestia, «Vuelta por fases» con fases y criterios (dolor máximo, checklist, test). Mientras dura, no salen los avisos de carga que no tocan.
- **Salud de la mujer** (botón en Recuperación; si tu perfil es de mujer o lo activas):
  - **disponibilidad energética** de la semana (necesita que registres comida y peso; si faltan datos, lo dice);
  - **cribado de RED-S** (8 preguntas, cada 3 meses): orientativo, no es un diagnóstico;
  - **regla ausente o irregular** según «Mi ciclo»;
  - **analíticas** (ferritina, hemoglobina, vitamina D…) con su tendencia y recordatorio;
  - **suelo pélvico:** anota síntomas con un toque; propone reducir impactos y una rutina;
  - **embarazo y posparto:** modo que bloquea el plan con IA y guía la vuelta por fases (con el alta de tu médica o matrona).
  Igual que «Mi ciclo»: **cifrado, nunca va a la IA y tu entrenadora no lo ve**. Cada aviso recomienda consultarlo con un profesional. «Borrar mis datos de esta sección» lo elimina.

## Nutrición

- **Buscar alimentos** (OpenFoodFacts) o **escanear el código de barras** con la cámara.
- **Menús de comidas** (desayuno, comida, merienda, cena…): ★ en una toma guarda sus alimentos y cantidades con el nombre que quieras (p. ej. «Menú L-V desayuno»); otro día, un toque en el menú lo añade a su toma, «Cargar menú» (icono de lista) lo vuelca en cualquier toma, y en **«+ Alimento» → pestaña «Menús»** eliges toma y menú aunque ese día no tengas nada registrado. Si repites nombre, se sustituye (te avisa). Y **repetir una comida de ayer** con un toque.
- El objetivo del día se ajusta si es día de entreno (también cuenta una sesión planificada).
- **Hidratos según el día:** en **Ajustes → Objetivo nutricional**, pon los gramos de hidratos para día de lanzamientos, de gimnasio y sin entreno (los de tu plantilla). El día muestra cuál aplica.
- **Composición corporal** (`/nutrition/composition`, desde «Cocina»): registra una medición ISAK (pliegues, perímetros, diámetros) a mano o importando CSV/JSON con vista previa. Calcula el somatotipo (somatocarta con tu trayectoria) y las 4 masas en kg y %, con la evolución en una gráfica y una tabla. Se guarda **cifrado**, **no va a la IA** y **tu entrenadora no lo ve**.
- **Agua:** vasos con un toque; el objetivo sube los días con sesión y con calor (Ajustes → Agua).

## Finanzas

- **Cuentas y movimientos:** gasto e ingreso simples, o un movimiento repartido en varias líneas. La contabilidad es de partida doble: el saldo siempre cuadra.
- **Presupuestos** por categoría, con aviso al acercarte o pasarte.
- **Suscripciones:** cobros periódicos que se contabilizan solos.
- **Importar extractos:** CSV de tu banco (eliges columnas una vez y guardas el formato) o Norma 43. Si reimportas un extracto solapado, no se duplican movimientos.
- **Flujo de caja** y gasto por categoría.
- **Gastos deportivos:** al crear un gasto, activa «Gasto deportivo» y, si quieres, elige la competición; o toca 🏅 en un movimiento ya guardado. La tarjeta los suma por temporada y por competición.
- **Becas y saldo de la temporada:** activa «Ingreso deportivo» en una beca, premio o patrocinio (o 🏅 en el movimiento). La tarjeta muestra ingresos frente a gastos deportivos, el saldo y la previsión a fin de año al ritmo actual.

## Crear tu planificación con IA

**Plan → Créalo con IA** (o Entreno → Crear plan con IA). Requiere tu IA configurada (Ajustes → IA) y el permiso de IA activado (Ajustes → Privacidad e IA).

1. **Cuestionario sin escribir:** objetivo, disciplina, nivel, edad, qué días y cuántos minutos, duración (4–12 semanas) y fecha de inicio, **dónde entrenas cada día** y **con qué material**, molestias y ejercicios que prefieres evitar, intensidad y estilo.
2. **Seguridad:** si marcas dolor en el pecho, mareos, una condición cardíaca, embarazo o posparto reciente, o una cirugía en los últimos 6 meses, **no se genera el plan**: consulta antes con un profesional sanitario.
3. **Mi ciclo** (si tu perfil es de mujer): opcional, se puede saltar. Ver Recuperación.
4. **Genera** → queda como **borrador**: revisa semanas, días y ejercicios. Si se solapa con tu plan importado, te avisa.
5. **Activar en mis entrenamientos** crea las sesiones planificadas. Hasta entonces no toca tu calendario.

En cada día del plan:

- **Versión suave:** menos volumen y sin impactos, con un toque.
- **Ajustar este día:** «hoy entreno en casa / en el parque…» cambia los ejercicios por otros que encajan con el material de ese sitio.
- **Cambiar un ejercicio** (dentro de «Ajustar este día»): eliges entre alternativas.

Al terminar cada semana, **«¿Cómo fue?»** (fácil / bien / duro + dolor) ajusta la semana siguiente (±1 serie, ±1 RIR) sin volver a llamar a la IA.

Lo que se envía a tu IA: solo tus respuestas del cuestionario (incluidas las zonas con molestias que marques; las lesiones activas vienen marcadas y puedes quitarlas). Nunca tu ciclo, tus registros de recuperación, tus notas ni tu nombre.

## Estudio

Requiere configurar tu IA en **Ajustes → IA** y activarla en **Ajustes → Privacidad e IA**: está desactivada hasta que la autorizas, porque envía texto al proveedor que elijas.

- **Apuntes:** sube PDF, PPTX, DOCX (Word), TXT o Markdown. Se procesan en segundo plano y, si fallan, puedes reintentar.
- **Chat:** preguntas sobre tus apuntes, con las fuentes citadas.
- **Flashcards:** se generan desde un documento, a mano, con huecos, desde una imagen o desde Anki, y se repasan con repetición espaciada.
- **Coach semanal:** un informe de tu semana de entrenamiento. Tus lesiones no se envían a la IA.
- **Pregunta a tus datos:** «¿cuánto he lanzado este mes?». Se envía un resumen numérico de tus entrenos (nunca salud, ciclo ni notas).
- **Horario y exámenes:** clases semanales (con fecha de fin del cuatrimestre) y exámenes. Si un entreno planificado cae el día de un examen o la víspera, te avisa.
- **Horas de estudio (`/study/focus`):** gráfica de la semana y horas por asignatura. El temporizador es uno solo, en Estudio → «Pasos»: pon la asignatura y empieza un paso (o «Foco libre», sin IA); cada bloque de foco terminado se anota solo, y si sales a mitad con ≥ 1 min te ofrece anotar lo real. Sin temporizador, «Anotar» a mano.

## Paquete de estudio por tema (novedad de la v2.6)

Dentro de una asignatura (`/study/modules/…`), sección **Resumen y web de estudio (IA)**. La web de estudio (el juego tipo ASO Quest) se abre con **Web de estudio · Modo Juego** arriba, con **Abrir la web de estudio de la asignatura** o, por tema, con **Web de estudio del tema**:
1. Sube los apuntes del tema (PDF o PPTX) y asígnalos a la asignatura. Si el tema tiene varios ficheros, márcalos en «Sumar otros apuntes».
2. La primera vez te pregunta **«¿Cómo es tu examen?»** (teórico, práctico, test, desarrollo y su peso). Puedes cambiarlo cuando quieras; solo afecta a lo que generes a partir de entonces.
3. Pulsa **Generar paquete**. Tarda unos minutos y puedes salir de la página. Si Google está saturado («high demand», error 503), Atlenza espera y lo reintenta solo; si aun así falla, pulsa **Reintentar lo que falta** más tarde. Al acabar verás «Listo». Si queda «Parcial», pulsa **Reintentar lo que falta**; **Empezar de cero** lo rehace todo.
4. **Resumen**: lo que cae seguro primero, luego lo probable y al final lo que sobra; arriba, «si solo tengo 10 minutos». Las soluciones de la autoevaluación están plegadas: inténtalo antes. Lo que el temario tenga mal sale marcado como **Errata**.
5. **Web de estudio (Modo Juego)**: los niveles usan las preguntas del paquete. En las de **desarrollo** escribes, miras la rúbrica y marcas los puntos que cubrías. Si tu comando es correcto aunque no coincida, **⚖️ Mi comando también vale**: cuenta como acierto y queda en **Apelaciones** para probarlo en la máquina virtual. El **Examen final** se abre con ★★ en el Jefe (o con el modo libre): cronometrado, sin pistas ni vidas, con nota sobre 10.

Tu progreso del juego se guarda en tu cuenta: lo ves igual desde el móvil y el ordenador.

## Novedades de la v3.18

**Medir sobre el vídeo.** En un intento con vídeo: «Ver vídeo» → «Medir».

**Dibujar:** «Línea» o «Ángulo» (lado, vértice, lado). Toca para poner la marca, arrastra para afinarla con la lupa y pulsa «Fijar». Cada dibujo se queda en su fotograma. La línea da su inclinación solo si has marcado la horizontal.

**Salida:**

1. **Suelta y fps:** los mismos que en «Comparar».
2. **Horizontal:** algo horizontal de verdad que salga en el vídeo, marcado en el fotograma de la suelta.
3. **Implemento:** siempre el mismo punto, en 3 fotogramas o más tras la suelta. El primero se marca dos veces: así se sabe tu precisión.
4. **Punto fijo del fondo:** en el primer y el último fotograma. Si se mueve, se movió la cámara y no hay resultado.
5. **Escala (opcional):** una longitud que hayas medido y que esté en el plano del lanzamiento. Vale el largo de tu jabalina; no son los metros del lanzamiento. Sin ella no hay velocidad (sale en m/s y en km/h).
6. **Punta y cola (jabalina):** dan la actitud y el ángulo de ataque (actitud − salida).

- **Graba de lado y con el móvil quieto.** El margen no incluye una cámara torcida ni un lanzamiento que se va del plano.
- **Lo que baja el margen es el tiempo que cubren los puntos,** no cuántos son: 3 seguidos a 240 fps no sirven de mucho. La escala también lo baja.
- El margen es al 95 %: 1 de cada 20 veces el valor real puede quedar fuera.
- Se guarda solo tras cada marca. Si cambias o borras el vídeo, se borran sus medidas.

## Novedades de la v3.17

**Comparar dos lanzamientos.** En Entreno, «Comparar vídeos de lanzamientos» (o «Comparar» en un intento con vídeo):

1. Elige el vídeo A y el B. Puedes filtrar por implemento.
2. La primera vez, en cada uno, muévete hasta el fotograma de la suelta, revisa los fps de grabación y pulsa «Marcar la suelta aquí».
3. Reproduce o avanza paso a paso. A 0 ms los dos están soltando. Un paso es un fotograma del vídeo con más fps.
4. «B −» y «B +» corrigen el desfase si marcaste un fotograma antes o después. No se guarda; para arreglarlo de verdad, pulsa «Suelta» y vuelve a marcar.

- **Fps de grabación:** si el vídeo se ve a cámara lenta aquí, pon los fps con los que grabaste (240 o 120). Si se ve a velocidad normal, deja los que propone.
- La suelta tiene el margen de un fotograma: a 60 fps, unos ±8 ms.
- «Ampliar» enseña uno a toda la pantalla y puedes alternar entre A y B.

## Novedades de la v3.16

**Vídeo de tus lanzamientos.** En una sesión de técnica ya hecha, cada intento tiene «Añadir vídeo»:

1. Elige el vídeo, muévete con la barra o los botones y pulsa «Marcar inicio» y «Marcar fin».
2. Pulsa «Cortar y subir». Solo se sube ese trozo, sin sonido.
3. Con «Ver vídeo» lo pasas a cámara lenta o fotograma a fotograma.

- **Si grabaste a cámara lenta y salen 30 fps,** el iPhone lo ha convertido. En Fotos: Compartir → Guardar en Archivos, y elígelo desde Archivos.
- **Guarda el original:** los vídeos no entran en las copias de seguridad.
- Caben 60 MB por trozo y 1 GB en total. Lo que está en la papelera también cuenta, hasta 7 días.
- Si quitas un intento con vídeo, el vídeo no se borra: queda abajo, en «Vídeos sin intento».
- Solo lo ves tú. Si sale otra persona, pídele permiso.

## Novedades de la v3.15

- **Tus datos de salud, solo si dices que sí.** Al entrar verás las condiciones nuevas con un apartado opcional para la salud. Si no lo marcas, la app te lo pedirá cuando vayas a guardar el primer dato. Sin aceptarlo puedes usar todo lo demás.
- **Si usas el Atajo de Apple Salud,** acepta cuanto antes: hasta entonces los envíos se rechazan.
- **Para retirarlo:** Ajustes → Privacidad y derechos → «Retirar y borrar mis datos de salud». Los borra para siempre; expórtalos antes si quieres una copia.
- **Si eres entrenadora:** antes de crear una ficha, entrega la hoja informativa (enlace en la propia casilla).

## Novedades de la v3.14

**Si administras el servidor:** en *Administración → Copias de seguridad* puedes descargar las copias cifradas. Baja siempre los dos ficheros de la misma fecha y súbelos a tu nube. Guarda en otro sitio tu clave privada de age y el fichero `.env.production`: sin ellos la copia no sirve para recuperarlo todo. Desde la v3.19 puedes conectar ahí **Google Drive** para que se suban solas, cifradas.

## Novedades de la v3.13

**Si eres entrenadora:** en la ficha de una atleta sin cuenta, «Pasar a tener cuenta» crea un enlace de un solo uso. Cópialo y mándaselo solo a ella: quien lo abra primero se queda con la ficha. Antes de hacerlo:

- Dejas de ver la ficha: solo verás lo que ella te permita. Si no marca «Puede planificar mis sesiones», no podrás mandarle planes.
- Ella puede borrar todo el histórico al crear la cuenta. Si necesitas una copia, descárgala antes en «Privacidad».
- Tus notas de la ficha se borran. Las que pusiste en sus sesiones sí las leerá.
- Las cuotas siguen en «Cuotas» con el alias. Si ella borra su cuenta, se borran; los ingresos que ya pasaste a Finanzas se quedan.

**Si eres atleta y te llega el enlace:** pon tus datos, elige si te quedas con lo que ya hay o empiezas de cero, y marca qué puede ver tu entrenadora. Recuperación y nutrición van sin marcar. Lo cambias cuando quieras en Ajustes. El enlace crea una cuenta nueva: no se une a una que ya tengas.

## Novedades de la v3.12

Para entrenadoras, con atletas sin cuenta:

- **Anotar lo que hizo:** en la ficha, «Por anotar» lista lo planificado de los últimos 14 días. «Hecha» y el RPE son 2 toques; «No hecha», uno. Si no sabes el RPE, déjalo sin dato.
- **Seguimiento** (desde la ficha): cumplimiento de 4 semanas, carga (fitness, fatiga y forma), marcas, tests y las últimas sesiones para corregir RPE, minutos o nota. La carga sale del RPE por la duración: si falta uno de los dos, puede faltar. No escribas dolor, lesiones ni nada de salud.
- **Comparativa** (`/coach`): atletas con y sin cuenta juntas. Una sesión «no hecha» cuenta en contra.
- **Para revisar** (Mis atletas): planes que acaban en 7 días o menos, atletas sin plan y competiciones de todas en 60 días. «Aviso de fichas sin registro» está apagado hasta que pongas cuántos días. En «Hoy» hay un acceso directo.
- **Cuotas:** apúntalas en la ficha y márcalas como pagadas; «Cuotas» en Mis atletas da el resumen del mes (cobrado, pendiente y atrasado). Son apuntes: la app no cobra ni avisa a nadie. «Pasar a Finanzas» prepara un ingreso en borrador que solo se guarda si lo aceptas, sin el alias. Si borras la ficha se borran sus cuotas, pero no los ingresos que ya aceptaste.

## Novedades de la v3.11

Para entrenadoras, en **Mis atletas** → ficha de una atleta sin cuenta:

- **Plan (subir, crear o copiar):** sube el PDF, Word o JSON; créalo a mano; o copia una semana tipo o un plan tuyo. Si copias o creas, queda como **borrador** en «Ver el plan completo» hasta que pulses «Activar en la ficha». Al subir un fichero puedes escribir el nombre real de la atleta para que la app te avise si sale en el plan: no se guarda. Sin escribirlo, solo detecta líneas como «Nombre:» o «Atleta:».
- **Competiciones:** añádelas y aplica el afinamiento de los días previos.
- **Entregar a la atleta:** descarga el PDF, ábrelo para imprimir o crea un enlace de solo lectura (30 días, o los que elijas hasta 90). **Cópialo al crearlo: no se vuelve a mostrar.** Quien tenga el enlace ve el plan; revócalo si se filtra. Un calendario que ya lo haya importado conserva lo descargado.
- **Privacidad:** descarga sus datos, limita el tratamiento (no podrás planificar ni ver su plan, y sus enlaces dejan de funcionar) o borra la ficha escribiendo su alias. No se puede deshacer.
- **Retención:** en «Mis atletas» eliges a los cuántos meses de archivada quieres que te avise.
- **Tu cuenta:** no podrás eliminarla mientras tengas fichas; expórtalas o bórralas antes.

## Novedades de la v3.10

Sin funciones nuevas: es una versión de velocidad y mantenimiento.
- **«Hoy» y las páginas de Entreno, Recuperación y Nutrición** hacen menos consultas y descargan menos código. En el móvil puede notarse algo más ágil; en las mediciones del entorno de pruebas la diferencia de tiempo no se distingue del ruido.
- **«Reintentar»** en una página que falló (por ejemplo, al volver la red) ahora la vuelve a pedir de verdad.
- **Cerrar todas las sesiones** sigue echando a todos los dispositivos. Lo único distinto: al volver a entrar, vas a «Hoy» en vez de a la página donde estabas.

## Novedades de la v3.9

- **Plan en JSON:** además de PDF y Word, puedes subir el plan como fichero JSON (`atlenza-plan` v1, formato en `docs/formato-plan-json.md`) por la misma pantalla de importar. Verás la vista previa con los días que cambian y los kg que suben o bajan con tu RM actual antes de aceptar; un fichero con errores no se importa y cada error dice en qué campo está. Lo ya hecho nunca se toca.
- **Exportar la semana** (Entreno → «Exportar la semana»): elige un día de la semana y descárgala en markdown (legible) o en JSON (se puede volver a importar como plan). Dolor, sensaciones, control de la mañana y medidas solo salen si marcas «incluir datos de salud».
- **Condiciones para competir:** con reglas `compete-pain`, `compete-phase` o `compete-criteria` (Ajustes → «Mis reglas», sin valores por defecto) ves en «Hoy» y en la cuenta atrás si «Puedes», «No todavía» o «Falta dato», con el motivo. Sin datos nunca dice «Puedes». Solo avisa: nunca te impide competir.

## Novedades de la v3.8

- **Control de la mañana** (Recuperación → «Mañana»): defines tus propias zonas y síntomas (máx. 20) y eliges qué días se pregunta cada uno; ninguno viene preseleccionado. Dolor 0-10 por zona, síntomas sí/no y VFC por varias lecturas (se guarda la media como rMSSD). Funciona sin red. Todo va cifrado y solo lo ves tú; tu entrenador/a solo con el permiso de recuperación.
- **Cierre de sesión:** al terminar de entrenar, «Cerrar sesión» pide sRPE, RIR (ya relleno con el planificado), lanzamientos por tipo y dolor durante la sesión. **El dolor nunca viene prerrellenado.** Si activas el aviso en Ajustes, la app te recuerda anotar el dolor a la hora y al día siguiente (una vez, respetando tus horas de silencio).
- **Domingo** (Recuperación → «Domingo»): perímetros, pliegues y fotos de progreso, cifrados y solo tuyos; ves la tendencia semanal (sin dato aparece «—», nunca 0). El ISAK sigue aparte. En Ajustes pones el tope de fotos.
- **Ajuste de kcal por medidas** (Nutrición → «Gasto»): con una regla `measure-adjust` activa, la app propone un cambio de kcal como borrador; solo cambia si pulsas «Aceptar», con topes de seguridad fijos (menores y sin fecha de nacimiento: solo mantener).
- **«Hoy»** ordena lo pendiente por estado: dolor por anotar, cierre pendiente, control de la mañana, semáforo y sesión del día (con su tope de lanzamientos si lo has configurado). Un solo botón destacado.
- **Condiciones y privacidad actualizadas** (zonas, dolor de sesión, medidas y fotos): al entrar tendrás que aceptarlas de nuevo.

## Novedades de la v3.28 (vídeo con tu entrenador/a)

- **Compartir un vídeo:** abre la sesión y, en el intento con vídeo, «Compartir». Marca la casilla y «Compartir este vídeo». Solo se comparte ese. El botón sale si tienes vínculo directo con un entrenador/a; un club no da acceso.
- **Leer sus comentarios:** salen debajo del vídeo. Si ves el vídeo, «Ir al 1,5 s» te lleva al momento que comenta. Puedes borrarlos; no se responden.
- **Dejar de compartir:** el mismo botón «Compartir» → «Dejar de compartir». Para todos a la vez: Ajustes → Privacidad y derechos. Si cambias el vídeo de un intento, el nuevo no se comparte.
- **Si eres entrenador/a:** «Mis atletas» → «Vídeos compartidos». Colócate en el fotograma, escribe y «Comentar en el…». Los vídeos del iPhone (HEVC) pueden no verse en algunos ordenadores: ábrelos desde un iPhone, un iPad o un Mac.

## Novedades de la v3.27 (atletismo)

- **Talonamiento:** Entreno → «Talonamiento» (lanzamientos con carrera y saltos). Crea tu carrera con sus marcas en metros desde la línea. Cada vez que la uses, «Apuntar de hoy»: salida, viento (a favor +, en contra −) y distancia a la línea (antes +, pisado −). Verás la salida habitual según el viento. Solo lo ves tú.
- **Cambio de huso:** Finanzas → Viajes → en tu viaje, «Cambio de huso». Pon la zona de destino, el día de llegada y tus horas habituales. Salen los horarios de antes de salir y de los primeros días allí. Es orientativo.
- **Superponer dos vídeos:** Entreno → «Comparar vídeos», elige dos y marca la suelta; luego «Superpuestos». Ajusta la opacidad y, si hace falta, mueve B encima de A.

## Novedades de la v3.26 (clubes)

Todo está en **Clubes →** tu club.

- **Avisos:** arriba. Los publica el staff y nadie responde.
- **Aforo:** si el evento está completo y dices «Sí», entras en lista de espera y ves tu puesto. Cuando se libere una plaza te avisamos.
- **Cada semana** (staff): en «Crear un evento» → «Cada semana y aforo». Cada día es un evento propio; puedes borrar uno o ese y los siguientes.
- **Pasar lista** (staff): desde el día del evento, en la tarjeta → «Pasar lista». Abajo, «Asistencia (90 días)». Cada atleta ve solo su porcentaje; sin lista pasada pone «sin datos».
- **Coche compartido:** en la tarjeta del evento. Solo mayores de edad (pon tu fecha de nacimiento en Ajustes). Eliges el punto de encuentro de una lista: nunca escribas una dirección. Los nombres de quien va los ven solo quien conduce y el staff.

## Novedades de la v3.25 (estudio y nutrición)

- **Escuchar un resumen:** en el resumen de un tema, «▶ Escuchar». Puedes oírlo entero o solo «10 minutos», pausar y cambiar la velocidad. Usa la voz del móvil.
- **Mapa mental:** debajo, «🗺 Mapa mental». Toca un bloque para desplegar sus ideas.
- **Describir una comida:** Nutrición → Añadir → «Describir (voz o texto)». Dicta o escribe («200 g de arroz y una manzana»), pulsa «Preparar borrador», revisa gramos y «Anotar». Nada se anota antes. Sin IA, los gramos que no digas quedan vacíos.
- **Receta desde una foto:** Recetas → «Desde una foto (IA local)». Sirve una receta escrita o un plato (en ese caso es una estimación). Revisa y guarda.
- **Despensa:** en la lista de la compra, «Despensa». Apunta lo que tienes en gramos: al crear la lista desde el plan o desde favoritas se descuenta, y te dice lo que ya tenías. Sin gramos no se descuenta. No baja sola al cocinar: corrígela cuando gastes. Tachado lo comprado, «Guardar lo comprado en la despensa».

## Novedades de la v3.24 (tarjetas de estudio)

Todo está en **Estudio → Flashcards**.

- **Repasos mejor calculados:** cada tarjeta vuelve justo antes de que la olvides. Las fechas que ya tenías se respetan; el cálculo nuevo entra la próxima vez que repases cada una. Debajo de cada botón ves cuándo volvería. En «Cómo se calculan los repasos» eliges cuánto quieres recordar: más alto significa más repasos.
- **Frase con huecos:** escribe la frase entera, selecciona una palabra y pulsa «Tapar lo seleccionado». Cada hueco es una tarjeta, y ves cómo te preguntará antes de crearla.
- **Imagen con partes tapadas:** elige un esquema o una foto y arrastra el dedo sobre lo que quieras tapar. También puedes usar «Añadir zona en el centro» y las flechas. Si escribes qué es cada zona, saldrá en la respuesta.
- **Ver tarjetas:** busca, corrige o borra las de un mazo. Al cambiar una frase o una imagen, los huecos que siguen conservan su progreso.
- **Importar de Anki:** en Anki, Archivo → Exportar → `.apkg`. Atlenza te enseña primero cuántas tarjetas entran y cuántas ya tienes; no guarda nada hasta que pulsas «Importar». Llegan el texto y una imagen por cara, no el sonido ni las fórmulas dibujadas. Tope: 50 MB, 5.000 tarjetas y 500 imágenes por fichero.
- **Exportar a Anki:** dentro de «Ver tarjetas». Quita «Incluir mis fechas de repaso» si se lo vas a dar a otra persona.

## Novedades de la v3.23 (finanzas)

Todo está en **Finanzas → Más de Finanzas**. Al entrar tendrás que aceptar otra vez las condiciones: la política de privacidad explica los nombres que apuntas en los gastos compartidos.

- **Metas de ahorro:** pon para qué, cuánto y para cuándo. Te dice cuánto apartar al mes, contando este mes y el de la fecha. Apuntar una aportación no mueve dinero entre tus cuentas. Retirar, cambiar o borrar está en «Apuntes y cambios».
- **Saldo previsto:** tu saldo de hoy menos las suscripciones, lo que queda del presupuesto de cada viaje y las cuotas de club pendientes, a 30, 60 y 90 días. No cuenta tu nómina ni tus gastos del día a día, así que no es una predicción de lo que tendrás: es lo que ya está comprometido. Los reembolsos de la federación salen aparte porque no tienen fecha.
- **Patrimonio mes a mes** (en la misma pantalla): lo que tienes menos lo que debes al cierre de cada mes.
- **Suscripciones que se repiten:** al importar un extracto, Atlenza busca pagos con el mismo ritmo e importe parecido (mensuales o trimestrales, tres cobros; semanales, cuatro; anuales, dos). Las verás en «Presupuestos y temporada» → Suscripciones: revisa los datos y pulsa «Añadir», o «No es una» para que no vuelva a salir.
- **Gastos compartidos:** crea un grupo con nombres o motes, apunta quién pagó y entre quiénes se reparte (a partes iguales o a medida) y verás quién debe a quién. «Pagado» lo apunta como saldado. Solo lo ves tú; a las demás personas no les llega nada.

## Novedades de la v3.22 (recuperación y general)

- **Hábitos y recuperación** (Recuperación → «Hábitos y recuperación»): compara la mañana siguiente a los días con y sin cada hábito. Un día sin marcar cuenta como no hecho. Con menos de 7 días en algún grupo (se cambia abajo) solo dice cuántos faltan. Que dos cosas vayan juntas no quiere decir que una produzca la otra.
- **A qué hora acostarme:** en Recuperación, «Esta noche», pon a qué hora sueles levantarte. Suma parte de la deuda de sueño y algo más si mañana hay una sesión exigente o competición; si algo de mañana empieza temprano, adelanta el despertar. Después sale también en «Hoy».
- **Número en el icono:** con la app instalada en la pantalla de inicio y las notificaciones permitidas, el icono muestra los avisos sin leer. Al abrir los avisos se quita.
- **Tareas que se repiten** (Planificación → Tareas): elige la repetición al crearla. Al completarla aparece la siguiente; los atrasos no se acumulan. «Dejar de repetir» la deja como una tarea normal, y borrarla acaba la serie.

## Novedades de la v3.21 (fuerza)

Todo está en **Entreno → + Sesión → Fuerza**, y funciona sin cobertura si abriste el registro antes de perderla.

- **Superserie o circuito:** en el segundo ejercicio, abre «Calentamiento, superserie…» y pulsa «Unir al ejercicio anterior». Al marcar «Hecha» te dice qué toca; el descanso arranca al terminar la ronda. «Añadir ronda» suma una serie a cada ejercicio.
- **Tipo de serie:** Normal, Descendente, Cluster o AMRAP. El botón «Descendente» añade una serie con un 20 % menos. En un cluster pones las repeticiones totales, las de cada bloque y la pausa.
- **Mi barra y mis discos:** se guardan una vez, con las parejas que tienes de cada tamaño. Debajo del peso verás qué poner en cada lado. Solo sale en ejercicios de barra.
- **Calentamiento:** propone series al 40, 60 y 80 % de tu peso de trabajo. Cambia los porcentajes en «Cambiar porcentajes».
- **Series de la semana por grupo muscular:** al final del registro y en **Rendimiento → Fuerza**. Elige tu objetivo y nivel, o tus propios rangos. Cada serie suma 1 al grupo principal y 0,5 a los de apoyo. Los rangos son una referencia, no un límite.
- **Ejercicios propios:** ponles grupo muscular y tipo de carga en la Biblioteca. Sin grupo no entran en el recuento.

## Novedades de la v3.7

- **Mis reglas** (Ajustes → «Mis reglas»): los avisos de la app son reglas que defines tú. **Sin regla activa no hay aviso**: la app no trae ningún umbral de serie. Añade una desde el catálogo (nace vacía y desactivada), rellena tus valores y actívala. Puedes exportar tus reglas a un fichero JSON y volver a importarlas (verás una vista previa y nunca se borran las que no estén en el fichero). Si ya habías cambiado umbrales a mano, se convirtieron en reglas activas.
- **Lanzamientos:** al anotar una sesión técnica puedes marcar el tipo de cada lanzamiento (completo, aproximación, de pie, calentamiento, técnica), su peso y un recuento rápido. En Ajustes eliges qué cuenta para el tope semanal; sin configurar, el total suma todo y no hay tope.
- **Vuelta por escalones:** en tu protocolo de lesión cada fase puede tener tope de lanzamientos, intensidad máxima y «avanzar tras N sesiones sin dolor». La app te propone subir, repetir o bajar de fase con el motivo; la fase solo cambia cuando pulsas «Aceptar». Es un dato de salud: tu entrenadora solo lo ve si le diste el permiso de recuperación.
- **Fuerza:** en cada sesión ves el RIR planificado y el hecho. Con una regla `rir-deviation` activa, tras varias sesiones desviadas la app propone los kg de la próxima sesión (borrador, nunca cambia tu RM ni tu plan). Puedes elegir redondear la RM «al más cercano» o «hacia abajo», y marcar semanas de test de RM.

## Novedades de la v3.3

- **Energía y macros** (Nutrición → «Gasto»): ver las entradas «Basal, macros y sesiones» y «Plan por días» de la v3.2 más abajo; desde la v3.3 el editor de un día sale siempre, también sin objetivo general, y admite «Todo en %» y «El resto va a… Ninguno».
- **Mis atletas** (entrenadoras): `/coach/athletes` junta a las atletas con cuenta y a las fichas «sin cuenta». «Nueva ficha» pide solo un **alias** (no pongas el nombre real), año o categoría, disciplina, grupo y la casilla de conformidad. Verás el estado del plan («Plan hasta…», «acaba en N días», «Sin plan activo»). Archivar deja la ficha en solo lectura.
- **Importar un Word de mesociclo** en una ficha: sube el .docx y revisa el borrador; la cabecera con el nombre no se importa. Nada entra en el plan hasta que lo aceptas.
- **Desde la v3.11** se puede exportar, limitar y borrar una ficha, y entregar el plan (ver arriba). Antes de cargar datos reales de otras personas, revisa `docs/rgpd/README.md`.

## Novedades de la v3.4 a la v3.6 (nutrición completa)

- **Alergias e intolerancias:** en Nutrición → «Cocina y herramientas» → «Alergias e intolerancias» marcas las tuyas (se guardan cifradas). Al anotar un alimento, planificar una receta o recibir un menú te avisamos si coincide según Open Food Facts; **solo es un aviso, revisa siempre la etiqueta**, y un alimento sin datos se marca «sin datos», nunca como seguro. Si quieres, dejas que tu profesional las vea (permiso aparte, retirable).
- **Notas privadas (profesionales):** en la página de nutrición de una clienta puedes apuntar notas que solo ves tú; ella no las ve.

- **Alimentos de laboratorio:** al buscar un alimento, los genéricos de las tablas oficiales **ANSES-CIQUAL** (Francia) y **USDA FoodData Central** (EE. UU.) salen primero y llevan la insignia «Datos de laboratorio» (nunca los productos de marca ni los tuyos). La ficha dice de dónde viene el dato y, si el nombre está traducido automáticamente, te enseña el original. Los hidratos de USDA se guardan netos (sin la fibra). Lo que una tabla no trae sale como «sin datos», nunca como 0. Administración los importa una vez desde el servidor y revisa los nombres en español en **Administración → Alimentos de laboratorio**.

## Novedades de la v3.2

- **Entreno sin red:** en el gimnasio sin cobertura sigue anotando series, comidas, agua y hábitos: se guardan en el móvil y se envían solos al volver la red (o con «Enviar ahora»). Si cierras la pestaña, el formulario de sesión te ofrece «Recuperar» el borrador (dura 24 h). Al pulsar «Salir» se borra lo pendiente: avisa antes.
- **Eventos del club:** en tu club, «Eventos» muestra los próximos con tres botones (Sí · No · Quizá); un toque responde. Solo ves tu respuesta, no la de otras personas. Si el evento tiene cuota, tu «Sí» la apunta como pendiente (no se cobra desde Atlenza). Recibirás un único recordatorio si no has respondido, entre las 9 y las 21 h. «Añadir al calendario» y tu calendario `.ics` incluyen los eventos.
- **Gasto adaptativo:** Nutrición → «Gasto» estima cuánto gastas a partir de lo que comes y cómo cambia tu peso. Hasta tener unas tres semanas de datos dice «Aún calibrando». La propuesta semanal es un borrador con topes de seguridad; tú aceptas. Las menores de 18 solo ven «mantener». No sustituye a un dietista-nutricionista.
- **Basal, macros y sesiones (Nutrición → «Gasto»):** tu basal se calcula con la masa magra de tu último ISAK (si tiene menos de 90 días) o con peso, talla, edad y sexo. Con «Calcular cada día…» activado, el objetivo de cada día es basal × actividad diaria + las kcal de tus sesiones (las del reloj, las que anotes en el formulario, o una estimación por pulso o por duración y esfuerzo). Los macros pueden ir por «Mis reglas», en **% de las kcal** o en **g/kg**; la semana te muestra el reparto real. **Es una estimación**: el basal tiene un margen de ± 10 % y las kcal de un reloj de hasta un 30 %. Por eso la calibración compara con tu peso y lo que comes y te propone un ajuste (como mucho 0,05 por semana) que solo se aplica si aceptas. Solo lo ves tú.
- **Disponibilidad energética (Nutrición → «Disponibilidad energética»):** (lo que comes − lo que gastas entrenando) ÷ tu masa libre de grasa, por día y en media de 7 días. Sirve para cualquier sexo; por defecto el objetivo es 40 en hombres que entrenan y 45 en mujeres, y por debajo de 30 es «baja» (los puedes cambiar). Necesita comida de al menos 4 días y tu masa libre de grasa: del ISAK de los últimos 90 días o, si no hay, de la báscula, marcada como «aproximada (bioimpedancia)». Orientativa, no es un diagnóstico. Solo la ves tú.
- **Lo que te queda hoy (Nutrición):** con lo que ya has anotado, lo que falta de energía y de cada macro. Si te pasas de grasa, se quitan hidratos de tu objetivo (10 g de grasa = 22,5 g de hidratos), pero nunca por debajo de tu mínimo de hidratos del día ni con la grasa por encima del 35 % de las kcal; si no cabe, te lo dice.
- **Desplazamientos (Nutrición → «Gasto» → «Desplazamientos»):** ir en bici no es una sesión: marca los días de la semana (o una fecha) en que vas en bici o en coche y cambia tu actividad diaria de ese día. Si tu reloj guarda el trayecto como entreno, no lo aceptes (o marca ese día como «Coche»), porque contaría dos veces. Las kcal del reloj de una sesión ya no cuentan dos veces la actividad diaria de esa hora.
- **Plan por días (Nutrición → «Gasto» → «Plan por días»):** cada día parte de tus **mínimos** (proteína 1,6 g/kg, grasa 0,8 g/kg e hidratos según el tipo de día, con tu peso) y el resto de las kcal va a los hidratos (o a la grasa, si lo eliges), así sube y baja solo con lo que gastes. Para fijar un macro cambia su unidad: **Mín, g, g/kg, kcal o %**. «Copiar este día a todos» repite un día en toda la semana. Para un día concreto, «Ajustar objetivo de este día» usa las mismas unidades y «Volver al automático» lo quita. «Todo en %» pone proteína, hidratos y grasa en porcentaje de las kcal del día (deben sumar 100; si no, te dice cuánto falta o sobra). «El resto va a… Ninguno» te deja fijar los tres macros y las kcal salen de su suma. Si pones un macro por debajo de tu mínimo, la app **avisa pero te deja**; si tu gasto no llega a cubrir los mínimos, sube las kcal hasta cubrirlos.
- **Exportar tus datos:** Ajustes → Privacidad → «Exportar mis datos»: elige módulos. Lo cifrado (ciclo, salud de la mujer, composición corporal, bienestar) solo sale si marcas la casilla aparte. Nunca incluye datos de otras personas.
- **Estudio:** puedes limitar cuántas tarjetas repasas al día («Hoy: X de N»); el resumen de cada tema tiene «Crear flashcards».
- **Pantallas más claras:** Entreno, Nutrición, Clubes, Finanzas y Estudio muestran una acción principal y pliegan el detalle («Más detalles», «Cocina y herramientas», «Más de Finanzas»…). Los botones miden al menos 44 px.

## Novedades de la v3.0.1 (preview): Apple Fitness y Apple Salud

- **Conectar el reloj y Salud:** Ajustes → Apple Fitness → «Generar token». Cópialo en el momento (no se vuelve a mostrar; si lo pierdes, revócalo y crea otro). Un Atajo del iPhone envía los datos con ese token; el mismo token sirve para entrenos y para Salud.
- **Entrenos del reloj:** llegan a una **bandeja de borradores** en Entreno. Cada uno muestra una comparativa y qué haría («la guarda como: …»). Nada entra en tu diario hasta que aceptas: «Crear aparte» o «Completar» una sesión tuya (solo rellena lo que le falte). Lo importado de Apple no se comparte con la IA, tu entrenadora ni tu club.
- **Salud diaria:** sueño, VFC, FC en reposo y peso. Si el campo está vacío se guarda; si coincide, se conserva; si **difiere de lo que anotaste a mano, no se pisa**: en Recuperación aparece un aviso para elegir qué valor queda. La VFC de Apple (SDNN) se puntúa solo contra su propia línea base.
- **Unidades:** el Atajo puede mandar kcal o kJ, m/km/mi, h/min/s, kg/g/lb. Un número sin unidad se interpreta en la unidad del campo. Las horas sin zona se toman como hora de Madrid; el sueño cuenta para el día en que te despiertas.
- **Sin Atajos, con archivo:** Salud → tu foto → «Exportar todos los datos», descomprime el .zip y en Atlenza (Ajustes → Apple → «Sin Atajos…», o Recuperación) elige `export.xml`. Escoge desde qué día importar (por defecto, 30 días) y revisa la vista previa. Los entrenos llegan como borradores en Entreno; sueño, FC en reposo, VFC y peso entran por día, y si algo difiere de lo que anotaste verás un aviso en Recuperación (no se pisa). Reimportar el mismo fichero no duplica nada.
- **Si algo no llega:** Ajustes → Apple Fitness → «Diagnóstico de conexión» (último envío y última prueba) y «Probar envío» (pega tu token; usa datos de prueba y no guarda nada).

## Novedades de la v3.0 (preview)

- **Hoy:** la portada te propone una sola cosa para ahora, con el motivo («Por qué»), y registra serie, toma, agua o gasto en uno o dos toques.
- **Menú por intención y barra móvil:** el menú se agrupa en Entrenar, Cuidarme, Organizarme y Con otras personas. En Ajustes → «Barra inferior (móvil)» eliges tus tres atajos; si no, Atlenza sugiere los que más usas. La IA vive ahora en Estudio y lleva la etiqueta «IA» donde actúa.
- **Nutrición:** reglas de macros por tipo de sesión (tirada, series, fuerza, descanso) y día de la semana, y objetivo manual para una fecha concreta.
- **Entreno:** «Importar historial» lee tu Excel o CSV en el navegador, te deja revisar las columnas y no duplica sesiones.
- **Privacidad:** tu recuperación (sueño, VFC…) solo la ve tu entrenadora o club si tú lo confirmas; verás un aviso en Hoy y Ajustes para los vínculos existentes. Edad mínima 14 años; tendrás que aceptar las condiciones de nuevo.
- **Seguridad:** las entrenadoras y administradoras deberán tener verificación en dos pasos o llave de acceso a partir de la fecha de corte. En un dispositivo compartido hay una tarjeta para borrar las copias locales.
- **Accesibilidad:** foco visible, texto que escala, menos movimiento si lo pides, y los gráficos tienen resumen y tabla. La declaración está en `/legal/accesibilidad`: cumplimiento **parcial** mientras no se pruebe con lector de pantalla.

## Novedades de la v2.11

- **Finanzas:** puedes editar una transferencia o un asiento partido (cambias importes, cuentas, categorías y notas; debe cuadrar). «Archivar» en cada cuenta la esconde y evita apuntes nuevos; aparece en «Archivadas» con «Reactivar». Al apuntar salen atajos con tus categorías más usadas.
- **Práctica de ejercicios:** en una asignatura, «Practicar» genera ejercicios desde tus apuntes, con pistas; escribes el código y «Corregir» te dice qué línea falla. No ejecuta nada y no guarda cambios en tu plan.
- **Examen:** si la asignatura no tiene fecha, Atlenza sugiere la del horario; tú decides («Usar fecha» / «Ignorar»).
- **Más ágil:** Finanzas y Nutrición actualizan solo lo que cambia, sin recargar toda la página.

## Novedades de la v2.10

- **Fuerza:** al añadir un ejercicio ves las series de la última vez como referencia (no cuentan hasta pulsar «Hecha»); «Hecha» arranca el descanso de esa serie.
- **Por qué:** bajo la disposición y el PMC hay una frase que explica el valor de hoy.
- **Planificación:** en el editor de día de un plan propio, marca los ejercicios y «Aplicar a todas las semanas»: ves antes y después, y solo «Aceptar y guardar» escribe. Los días con sesión hecha no se tocan.
- **Plan con IA:** las recomendaciones de dosis llevan citas con DOI.
- **Nutrición:** «+ Alimento» tiene «Menús» (tus combinaciones guardadas, primero las de la toma) y «Recientes / Habituales» con tu cantidad de siempre.

## Novedades de la v2.7

- **Apuntes en Word (DOCX)**, hasta 15 MB. Si el documento tiene contraseña o está dañado, se rechaza al subirlo: quítale la contraseña o guárdalo de nuevo.
- **Foto de la comida** hasta 10 MB; si es muy grande, el servidor la reduce antes de mandarla a la IA.
- **IA del servidor:** si la administración tiene un servidor de IA local, Atlenza lo usa primero. En **Ajustes → IA** y **Privacidad e IA** ves a dónde va tu texto; si está en «solo IA local», no se envía a ningún proveedor externo, los apuntes se buscan por texto y, si ese servidor está apagado, las funciones de IA dicen que no están disponibles.
- **Con IA local, el paquete de tema** puede tardar más (hasta 2 h en el peor caso); puedes salir de la página. Mejor temas de unos 50 000 caracteres como mucho.
- **Entrenadoras:** si no tienes permiso de recuperación de una atleta, su informe semanal ya no menciona su sueño, VFC ni FC en reposo.

## Novedades de la v2.5 (dónde está cada cosa)

**Finanzas**
- **Inicio de Finanzas** (`/finance`): balance neto, tus cuentas y los últimos movimientos. Presupuestos, flujo, emergencia, suscripciones, temporada y reglas están en **Más** (`/finance/more`).
- **Registro rápido:** elige Gasto o Ingreso y toca la cuenta o tarjeta (recuerda la última que usaste en este dispositivo). La transferencia es el enlace de abajo.
- **Historial** (`/finance/history`): filtra por tipo, cuenta, mes o fechas; toca un movimiento para **editarlo** o bórralo (confirmación). Las transferencias no se editan.
- **Presupuestos** (`/finance/budgets`): elige el mes, mira el reparto del gasto y los avisos («Excedido en X»). «Fijar límite» crea un presupuesto para una categoría que gastas sin límite. Cambiar un límite no altera los meses pasados.

**Estudio** (`/study`)
- **Resumir:** elige un apunte, un tema o pega un texto, y pide «Resumen TDAH», «Esquema visual» o «Informe TDAH». No se guarda nada hasta que pulsas «Guardar» y confirmas (siempre como apunte nuevo). Si algo no está en tus apuntes, lo dice en vez de inventarlo.
- **Pasos:** divide un tema en 4–6 micro-pasos de 5–15 min con un temporizador (10/2, 15/3, 20/5 o 25/5). Verás solo el paso actual. Elige la asignatura antes de empezar: cada bloque de foco terminado **suma a tus horas de estudio**. «Foco libre (sin IA)» usa el mismo temporizador sin generar pasos. Tus sesiones de pasos se guardan en tu cuenta (las ves en el móvil y en el ordenador).
- **Asignaturas:** agrupa apuntes y temas, pon la fecha del examen y la prioridad de cada tema (🔴 🟡 ⚪). Con el «Modo preparación» la lista se ordena según los días que quedan y marca lo que no llega.
- **Evaluar nivel** (dentro de una asignatura): test de 6, 8 o 12 preguntas sobre tus apuntes, con soluciones citadas y una nota estimada /10 que te dice qué falta para el 10. Tus intentos se guardan en tu cuenta («Último intento» y «Tus intentos»); si tenías resultados solo en este dispositivo, te ofrece importarlos una vez.
- **Planificar en el calendario** (dentro de una asignatura): convierte la ruta priorizada en bloques de estudio por día hasta el examen, respetando entrenos y clases. Es un borrador: cambia día o minutos, quita bloques y solo «Aceptar e incorporar al plan» lo guarda. Lo ves en Planificación → «Estudio del día».
- **Manual PDF:** genera un manual A4 de recetas con índice y pestañas de color; se descarga, no se guarda.
- **Espacio:** hasta 5 GB de apuntes; una barra en «Apuntes» muestra cuánto llevas.

**Entreno y planificación**
- **Rutinas:** marca varios espacios a la vez, mira «Por qué estas series» (con referencias) y edita el borrador día a día antes de «Activar».
- **«¿Cómo fue la semana?»:** propone cambios y solo se aplican al pulsar «Aplicar cambios».

**General**
- **Menú:** una cuenta nueva empieza con Entreno y Recuperación y puedes añadir el resto en Ajustes.
- **Confirmaciones y fechas:** diálogos propios en vez de los del navegador, fechas como «20 oct 2026» y decimales con coma.
- **Sin conexión:** solo se guarda lo imprescindible; las páginas de salud y finanzas ya no quedan en la caché.
- Detalle en [`CHANGELOG.md`](../CHANGELOG.md).

## Novedades de la v2.4 (dónde está cada cosa)

**Perfil fuerza-velocidad** (**Entreno → Tests → Perfil F-V**)
- Mide saltos SJ con 2 a 4 cargas distintas; la app calcula tu fuerza y velocidad máximas, tu potencia y si tu perfil está desequilibrado. Es solo para ti: no se envía a la IA ni a tu entrenadora. Paso a paso en [Tests de salto](#tests-de-salto-perfil-f-v).

**Combinadas**
- Si tu prueba es una combinada, las reglas de límite de ritmo rápido y de saltos también te avisan.

**Actividad**
- Si eres de un club, tu Actividad muestra cuándo cambió tu rol de staff y quién lo hizo.

## Novedades de la v2.3 (dónde está cada cosa)

**Navegación**
- En el móvil, la barra inferior tiene Inicio, tres destinos y **Más**; todo lo demás está en «Más», agrupado. Cualquier pantalla queda a dos toques como máximo.
- Entrenadoras: **Mis atletas** sale en el menú. Administración, Privacidad y Notificaciones también.

**Ajustes por grupos** (**Más → Ajustes**)
- Arriba hay un índice (Perfil y entreno, Entrenadora, Avisos y app, Conexiones e IA, Cuenta y seguridad, Tus datos y, si eres administradora, Administración). Toca uno para saltar a su grupo.

**Entreno, Tests y Clubes**
- **Entreno:** «Medir y analizar» a la vista y «Planificar y biblioteca» plegado. **Tests:** pestañas Resultados · Medir salto · Comparar · Curvas.
- **Clubes:** tus invitaciones, tus clubes y **Mis entrenadoras** (enlaza a Ajustes → Entrenador / atletas). En un club, el índice de secciones lleva a alertas, cumplimiento, miembros y cuotas.

## Novedades de la v2.1 (dónde está cada cosa)

**Tu prueba** (**Ajustes → Mi prueba**)
- Elige tu especialidad y **Nuevo entreno** abre en Pista (carreras, vallas, combinadas) o Técnica (saltos). En series de velocidad ves m/s; en fondo, ritmo. Los lanzamientos funcionan como siempre.

**Ejercicios con vídeo** (**Entreno → Ejercicios**)
- En tus ejercicios propios puedes añadir descripción y un vídeo **MP4 o WebM** de hasta 25 MiB. Pulsa «Ver vídeo» para reproducirlo; no se publica en ninguna URL. Si tu iPhone graba .mov, expórtalo a MP4. Tu entrenadora lo ve solo si le diste el ámbito de sesiones, y nunca lo edita.

**Curvas de referencia** (**Entreno → Tests → Curvas / Comparar**)
- Compara un test con una curva citada (estudio, autores, año, DOI). Necesitas tu fecha de nacimiento en el perfil. Entrenadoras y administradoras dan de alta las curvas; si no hay ninguna, el comparador aparece vacío.

**Protocolos de fisio** (**Recuperación → Fisio**)
- Si tu entrenadora te comparte un protocolo lo ves por fases, en solo lectura. Marca los criterios cumplidos y tu dolor del día. Ella necesita vínculo activo y el ámbito de recuperación; si lo retiras, se borra tu seguimiento (tu copia compartida se queda).
- Entrenadoras: crean y comparten desde la misma pantalla con el editor de texto (`# fase | dolor máx N`, `- ejercicio: dosis`, `? criterio`).

**Tus datos**
- **Descargar todos mis datos** incluye descripciones de ejercicios, curvas y protocolos. Al restaurar en una cuenta vacía no se recuperan los vídeos ni lo compartido.

## Novedades de la v2.0 (dónde está cada cosa)

**Clubes** (**Clubs** en el menú)
- Si te invitan a un club, aparece como pendiente: **tú decides** si aceptas y qué ve la entrenadora (carga, sesiones, recuperación, planificación, informes) y si puede planificar por ti. Ser del club no da acceso por sí solo.
- Tus **cuotas** las ves en el club; solo la administradora las apunta y marca. No hay pago dentro de Atlenza.

**Entrenadora: varias atletas** (**Entrenadora → Varias atletas**)
- Elige una semana tipo o un plan tuyo, marca atletas y revisa la simulación («qué pasa si»). Al aplicar, cada una recibe un **borrador**; no cambia nada hasta que lo activa.

**Estudio: mazos compartidos** (**Estudio → Flashcards**)
- «Mis mazos» y «Compartidos conmigo». Con **Compartir** invitas por email. Repasas con tu propio progreso; no puedes editar ni borrar un mazo ajeno. «Dejar» el mazo borra tu progreso en él.

**Recuperación**
- **Tendencias** (**Recuperación → Tendencias**): sueño, VFC, carga y días con molestia mes a mes; avisa con la causa, los valores y tu umbral. Los umbrales se cambian en **Mis reglas**.
- Si importas un plan con semanas «VFC», el calendario las etiqueta y el aviso de VFC solo salta en ellas.

**Salto** (**Entreno → Tests → Salto**)
- Sube un vídeo del salto, marca despegue y aterrizaje y confirma los fps **de captura** (el fichero puede decir 30 aunque grabaras en cámara lenta). Se guardan el mejor y la media. El vídeo no sale del navegador.

**Tus datos**
- **Ajustes → Tus datos → Descargar todos mis datos** incluye ahora tu progreso de flashcards y tus clubes y cuotas. Al restaurar en una cuenta vacía no se recrean clubes ni mazos compartidos.

## Novedades de la v1.10 (dónde está cada cosa)

**Telegram** (**Ajustes → Notificaciones**)
- Pulsa **«Vincular Telegram»**: te da un código de 8 caracteres que dura 15 minutos. Escribe al bot del servidor `/start CÓDIGO` y queda vinculado.
- Te llegan por Telegram los mismos avisos que por push, respetando tus horas de silencio. Los avisos de salud (ciclo, molestias, citas) solo dicen «Tienes un aviso en Atlenza», sin detalles.
- `/stop` en el bot, o «Desvincular» en Ajustes, lo corta. La administración puede mandarte por ahí el enlace de contraseña nueva.

**Strava** (**Ajustes → Strava**, si la administración lo ha activado)
- **«Conectar con Strava»** te lleva a Strava para dar permiso de leer tus actividades. Cada hora se importan las nuevas como sesiones, sin duplicados.
- **Por las condiciones de Strava, esas sesiones no se envían a la IA ni las ve tu entrenadora.** Cuentan en tu carga y tus gráficas, pero el coach semanal y «Pregunta a tus datos» no las usan.
- Al desconectar eliges si conservar o borrar las sesiones importadas.

**Nutrición**
- **Catálogo local de marcas españolas** (Hacendado, Carrefour, Dia, Eroski, Alcampo, Consum, Lidl y Aldi): se copia cada semana desde OpenFoodFacts y la búsqueda funciona aunque OFF no responda. Son datos de la comunidad: revisa la etiqueta si algo no cuadra.
- **Micronutrientes** (Nutrición → Micronutrientes): calcio, vitamina D, B12, magnesio, sodio, potasio y hierro, con la media de 7 días frente a tu objetivo. Los objetivos vienen con referencias generales (EFSA) y los puedes cambiar.
- **Mis alimentos:** crea los tuyos con sus valores por 100 g. Con **«Leer la etiqueta con la cámara»** se proponen los valores a partir de una foto (OCR); tú los revisas antes de guardar.
- **Foto de la comida** (en el diario, con tu IA y su permiso): la IA propone alimentos y gramos y tú confirmas o descartas cada uno. La foto no se guarda.
- **Plan de la semana con IA** (Nutrición → Plan): con al menos 3 recetas tuyas, propone una semana; eliges qué días añadir. No escribe nada sin tu confirmación.

**Estudio y planificación**
- **Horario de la universidad** (Estudio → Horario → «Importar el horario de la universidad (.ics)»): clases semanales y exámenes, con vista previa y sin duplicados.
- **Calendario de la federación** (Planificación → Competiciones): además de `.ics` y CSV, ahora acepta **Excel** y **PDF**. Revisa la vista previa: el PDF se lee por líneas «fecha + nombre + lugar».

**Finanzas y apuntes**
- **«Rellenar desde un ticket»** en «Movimiento»: lee el importe, la fecha y el comercio de una foto o PDF del ticket. Revísalo antes de guardar.
- Los **PDF escaneados** de apuntes ya se pueden subir: se leen con OCR en el propio servidor.

**Suplementos** (Recuperación → Salud): aviso con enlaces a la Lista de Prohibiciones de la AMA y a la CELAD. La responsabilidad de comprobarlo es tuya; Atlenza no copia ninguna lista.

## Novedades de la v1.9 (dónde está cada cosa)

**Entrar y permisos**
- Atlenza solo se usa **con permiso de su autor**: para crear una cuenta necesitas una **invitación** (un enlace que te da la administración, de un solo uso).
- La primera vez aceptas las **condiciones de uso** (`/legal/condiciones`).
- **¿Olvidaste la contraseña?** No hay emails. Entra con tu llave de acceso o con un código de recuperación, o pide a la administración un enlace para poner una nueva (dura 1 hora).
- **Acerca de** (Ajustes → Acerca de): versión, autoría, licencia y atribuciones.

**Tu propia IA** (**Ajustes → IA**)
1. Elige el proveedor:
   - **Google Gemini:** clave gratuita en Google AI Studio;
   - **OpenAI o compatible:** OpenAI, Mistral, Groq, DeepSeek, OpenRouter, Together o un **modelo local del servidor** si la administración lo ha activado;
   - **Anthropic (Claude).**
2. Pon el modelo y la clave y pulsa **«Guardar y probar»**. Se prueba con un mensaje corto sin datos tuyos; si falla, no se guarda nada.
3. Activa el permiso en **Privacidad e IA**. Lleva el nombre de tu proveedor y, si cambias de proveedor, se desactiva y tienes que volver a darlo.

Además:
- La clave se guarda **cifrada** y no se vuelve a mostrar (solo sus 4 últimos caracteres). No va en «Descargar mis datos».
- **Apuntes:** con un **modelo de embeddings** de 768 dimensiones (`gemini-embedding-001`, `text-embedding-3-small`, `nomic-embed-text`…) se buscan por significado. Sin él (o con Anthropic), se buscan por texto. Al cambiar de modelo se reindexan solos.
- Los datos de salud **nunca** se envían a la IA, sea cual sea el proveedor.

**Entreno**
- **Editar una sesión** ya no borra el RIR, el tempo, el descanso, las notas ni la velocidad de las series. «Repetir la última» solo copia el tempo y el descanso.

**Administración** (`/admin`, con 2FA o llave de acceso)
- **Cuentas:** suspender y reactivar (no se borran datos) y el enlace de contraseña nueva.
- **Invitar:** con email fijo o para cualquiera, rol y caducidad. El enlace se ve una sola vez: cópialo y envíalo por un canal privado.
- **Métricas y vigilancia:**
  - estado (todo en orden o el problema);
  - peticiones, errores y latencias de la última hora;
  - memoria, base de datos y cola.
  - Con Telegram configurado, los avisos te llegan al móvil.

## Novedades de la v1.8 (dónde está cada cosa)

**Para empezar**
- **Bienvenida** (te la ofrece el panel): elige qué partes de Atlenza usas, tu perfil y las horas sin avisos. Todo se cambia después en Ajustes.
- **Ajustes → Módulos:** oculta lo que no uses. No se borra nada.
- **Ajustes → Accesibilidad:** letra más grande y contraste alto.

**Avisos**
- **Campana** (arriba): todo lo que Atlenza te ha avisado en los últimos 60 días, aunque no tengas el push activado.
- **«Recordar en 1 h»** en cada aviso, desde la campana o desde la notificación del móvil.
- **Ajustes → Notificaciones:** horas de silencio. Los avisos de seguridad y de «entreno sola» llegan siempre.

**Si te equivocas al borrar**
- Al borrar una sesión, una comida o un movimiento sale **«Deshacer»** durante unos segundos.
- Después, **Ajustes → Papelera** lo guarda 7 días.

**Compartir con Atlenza** (con la app instalada, en Android)
- Desde el correo, el navegador o la galería: «Compartir» → Atlenza.
- Te propone qué hacer según el fichero:
  - calendario de la federación → competiciones;
  - PDF o zip del plan → importar el plan;
  - extracto → finanzas;
  - apuntes → estudio;
  - foto → molestia o justificante.
- Nada se guarda hasta que lo confirmas en la pantalla de siempre.

**Planificar y revisar**
- **Inicio → Semana** (o Plan → Mi semana): entreno, clases, exámenes, estudio, entregas, citas y competiciones juntos.
- **Revisión semanal** (el domingo te avisa): tu semana en cuatro líneas y tres preguntas. El **foco** sale en el panel toda la semana siguiente.
- **Objetivos** (menú): marca, test físico, racha de un hábito, gasto del mes o uno a mano. El progreso se calcula solo con lo que ya registras.

**Entreno**
- **Rendimiento → Informe de temporada:** una hoja para imprimir o guardar en PDF.
- **Modo competición → Viaje y tiempo:** guarda las coordenadas del estadio y, 16 días antes, verás el pronóstico con consejos para la bolsa.
- **Nueva sesión → De tu entrenadora:** plantillas que te ha compartido; «Copiar» las añade a las tuyas.
- **Entrenadoras:** en Nueva sesión, «Compartir plantillas con tus atletas».

**Estudio**
- **Flashcards → Examen simulado:** tarjetas al azar con tiempo. Las que falles vuelven hoy al repaso.

**Finanzas**
- **Movimiento sin categoría → «Sin categoría»:** elige una y marca «Aplicar a los parecidos». Los iguales (y los de las próximas importaciones) se categorizan solos.
- **Fondo de emergencia:** cuántos meses de gastos cubre tu dinero y cuánto falta para tu objetivo.

**Tus datos**
- **Ajustes → Exportar:** CSV de recuperación, comidas y estudio (además de entrenos y finanzas).
- **Ajustes → Lo que más y menos usas:** contador de páginas, solo en tu servidor. Se puede desactivar.

## Novedades de la v1.7 (dónde está cada cosa)

**Nada cambia tu planificación por su cuenta y la salud no sale de tu cuenta.**
- La rutina del cuestionario queda en **borrador** hasta que la actives.
- Lo de salud va cifrado: ni la IA ni tu entrenadora lo ven.

**Seguridad y privacidad**
- **Ajustes → Llaves de acceso:** añade la huella o la cara del móvil. En el login, «Entrar con llave de acceso». Solo funciona con HTTPS.
- **Ajustes → Privacidad y derechos:**
  - consentimientos con su historial;
  - **limitar el tratamiento** (pausa la IA, el acceso de tu entrenadora y los enlaces compartidos);
  - pedir rectificación, supresión u oposición (queda registrado);
  - plazos de conservación.
- **Ajustes → Actividad reciente:** el registro está encadenado. Si alguien lo altera en la base de datos, verás el aviso.
- Avisos push de lo sensible: llave nueva, enlace compartido, datos descargados…
- En el login, enlaces a la **política de privacidad** y al **aviso legal**.

**Entreno → Crear mi rutina**
- 5 pasos: tú, salud, tests, objetivos y horario.
- Si marcas algo en salud, te pide hablar antes con un profesional sanitario.
- Sale tu perfil, la rutina en borrador y una **gráfica de lo que puedes lograr si la sigues**:
  - línea esperada y franja prudente–optimista;
  - es una estimación, no una promesa.
- Repite los tests cada 4 semanas («Anotar test»): tus puntos aparecen sobre la curva.
- **Series, repeticiones y descanso justificados:** en cada ejercicio del borrador, «Por qué estas series» explica la pauta (series semanales por grupo, repeticiones, esfuerzo y descanso según tu objetivo y nivel) con las citas científicas y el enlace público a cada artículo (DOI). Son pautas generales de la literatura, no un consejo médico.
- **«Editar este día»** (solo mientras es borrador): cambia series, ejercicios o descansos de ese día; nada pasa a tus entrenamientos hasta que pulses «Activar».

**Entreno y competición**
- **Etiquetas** en cada sesión, con su **Diario técnico** (Entreno) para buscar por etiqueta.
- **Entreno → Comparar sesiones:** dos sesiones lado a lado.
- **Jabalina:**
  - lanzamientos por implemento y semana;
  - récords por temporada y categoría (pon tu fecha de nacimiento en el perfil).
- **Modo competición:**
  - el «Simulador de intentos» calcula a qué hora te toca cada uno según atletas, tu orden y el tiempo por intento;
  - calentamientos de **pruebas combinadas**.
- **Planificación → Importar calendario de competiciones:** `.ics` de la federación o CSV `fecha;competición;lugar`. No duplica.

**Recuperación → Bienestar**
- **Diario de sueño:** horas en la cama, latencia, despertares, calidad, cafeína (te dice cuánta te quedaba al acostarte) e higiene, con consejos.
- **Ánimo y estrés:** con tendencia de 7 días. Si el ánimo sigue bajo, te anima a hablarlo; la **línea 024** atiende 24 h.
- **Escalas:** EVA (dolor) y dos escalas propias de Atlenza (brazo y hombro, Aquiles). No son cuestionarios validados: sirven para ver tu tendencia, no son un diagnóstico.
- **Movilidad sugerida** según la fatiga por zona de tu última sesión. El umbral es el del semáforo, en Mis reglas.
- **Respiración guiada:** caja, 4-7-8 para dormir, coherencia y activación antes de competir.

**Otros cambios en Recuperación**
- **Fotos de una molestia:** se reducen y pierden el EXIF en el móvil antes de subir, y se guardan cifradas. Pulsa la fecha para verla.
- **Citas y suplementos:**
  - **Informe anual de salud:** enlace de 7 días con 12 meses mes a mes;
  - **Calendario de tomas:** eliges los días de cada suplemento y marcas lo que tomaste. Sin dosis.

**Salud de la mujer**
- En Ajustes de la sección: **anticoncepción** y **etapa** (peri o posmenopausia).
- Sale una explicación de cómo cambia la lectura de tus datos y, en la menopausia, pautas y registro de síntomas.

**Nutrición**
- **Plan semanal:** tus recetas por día y comida. Un botón pasa los ingredientes de la semana a la lista de la compra.
- **Lista de la compra → Escanear en el súper:** lo que escaneas se tacha si estaba en la lista; si no, se añade (con el Nutri-Score).
- **Sudoración:**
  1. pésate antes y después de entrenar;
  2. apunta lo que bebiste;
  3. sabrás tus litros por hora y cuánto beber para no perder más del 2 %.

**Estudio**
- **Flashcards:** «Crear tarjetas a mano (sin IA)»; pega varias como `pregunta | respuesta`.
- **Trabajos y entregas:** avisos («en 2 días y sin empezar»), estado, nota y media ponderada.
- **Horas de estudio:** «Cuándo te concentras mejor», con tus franjas de los últimos 60 días.

**Finanzas**
- **Presupuesto de la temporada:**
  - lo que prevés por concepto y lo que cuesta de media una competición;
  - la previsión toma lo mayor entre tu ritmo actual y las competiciones que quedan.
  - Cuenta los movimientos marcados con 🏅.
- **Clip en cada gasto:** adjunta el justificante (PDF o foto). Se guarda cifrado.
- **Suscripciones:**
  - si un cargo del banco es mayor que lo guardado, aparece un aviso con «Actualizar»;
  - «Cambiar importe» deja constancia de la subida.

**Plataforma**
- **Sin conexión:** además de las sesiones, el **agua**, los **hábitos** y las **comidas** se guardan en el móvil y se envían al volver la cobertura.
- **Inicio → «De un vistazo»:** el día en una lista ligera. Añádela a la pantalla de inicio.
- **Cuentas de demostración** (solo administración, en Ajustes → Estado del servidor):
  - elige un público (principiante, corredora, persona mayor, posparto o lanzador);
  - entra con los datos que salen (**solo se muestran una vez**) en una ventana privada;
  - son datos inventados y se borran solos a los 30 días.

## Novedades de la v1.6 (dónde está cada cosa)

**Nada de esto cambia tu planificación por su cuenta.** Lo que sugiere (kg del día, afinamiento, recolocar) aparece junto al plan y solo se aplica si pulsas «Usar» o «Aplicar». El afinamiento se quita con otro botón y el día vuelve a ser el original.

**Entreno**
- **Kg del día:** en el registro de fuerza, tras la primera serie con RIR (o velocidad), aparece «Kg del día de X» con el motivo. «Usar en las series que quedan» lo copia al formulario. Como mucho se aleja un 5 % del plan (Mis reglas).
- **Fatiga por zona:** al cerrar la sesión, puntúa hombro, codo, espalda… de 0 a 10. La tendencia sale en Recuperación.
- **Entreno → Análisis de jabalina:** clave técnica (escríbela en la sesión técnica), equivalencia entre pesos, «¿día bueno o progreso?», mínimas con fecha límite y previsión de marca. Si no hay datos suficientes, lo dice.
- **Entreno → Prehabilitación:** rutinas de hombro y codo, marcado de un toque y adherencia de la semana.
- **Entreno → Temporadas:** año frente a año.
- **Registrar sin cobertura:** si guardas una sesión sin conexión, se queda en el móvil («N sesiones sin enviar») y se manda sola al volver. Solo sesiones; el agua y los hábitos necesitan conexión.

**Planificación**
- **Afinamiento:** en el modo competición de una competición A, «Aplicar el afinamiento» recorta un % de series los días previos (Mis reglas: días y %). «Quitar el afinamiento» lo deshace.
- **Recolocar:** en una sesión planificada que no hiciste, «Recolocar la sesión» propone hasta 3 días que respetan las horas entre lanzamientos, tus exámenes y (si usas el ciclo) los días previstos con síntomas. «Mover aquí» la mueve.
- **Semanas tipo:** en tu plan propio, guarda una semana como tipo y aplícala a otra.
- **Semáforo del día** en Inicio: normal, suave o descanso, con el porqué.

**Recuperación**
- **Antropometría:** perímetros y pliegues con tendencia.
- **Citas y suplementos:** citas de fisio o médico con aviso la tarde anterior; suplementos con lote y «comprobado en la lista oficial». La app no dice si algo está permitido: compruébalo siempre. Desde aquí creas el **enlace para tu fisio**.
- **Importar de Apple Health:** en el iPhone, Salud → tu foto → Exportar todos los datos; descomprime y elige `export.xml`. Se lee en el móvil y solo se envían sueño, FC en reposo, VFC (SDNN), peso y el resumen de cada entreno; los entrenos van a la bandeja de Entreno y lo que difiera de lo anotado se avisa sin pisarlo.
- **Mapa del dolor:** toca la zona en la silueta (delante y detrás) al anotar una molestia o una sensación. En «Sensaciones al terminar» el color indica cuánto duele: ámbar = leve (1–3), naranja = moderado (4–6), rojo = alto (7–8) y rojo intenso = muy alto (9–10).

**Salud de la mujer** (cifrado; ni la IA ni tu entrenadora lo ven)
- **Tu patrón:** con 3 ciclos registrados, compara tu rendimiento en días con y sin síntomas. Si la diferencia puede ser casualidad, lo dice.
- **Próximos días (aprendido de tus ciclos):** probabilidad de síntomas según tus registros.
- **Salud ósea:** cribado y aviso para pedir valoración; recordatorio opcional de trabajo de impacto.
- **Enlace para tu médica:** 7 días, revocable.
- **Hierro:** marca «Fe» al anotar comidas ricas en hierro; verás cuántos días de la semana llegas.
- **Entreno sola, con aviso** (Salud de la mujer → «Entreno sola» → Abrir):
  1. Invita a tu contacto por su email de Atlenza; tiene que aceptarlo desde su cuenta.
  2. Al salir, elige cuánto tardas y pulsa «Salgo». Al volver, pulsa «Llegué».
  3. Si se pasa la hora, tu contacto recibe un push. Solo push: sin SMS ni email, y tu contacto necesita la app instalada con notificaciones.

**Nutrición**
- **Lista de la compra** (botón en Nutrición): añade a mano o elige favoritas y «Añadir sus ingredientes».
- **Recetas:** ingredientes con sus macros por 100 g (o búscalos en OpenFoodFacts) → macros por ración. «Anotar hoy» o «A favoritas».
- **Comida del día de competición:** en el modo competición, lo que toca ahora sale resaltado. «Editar» cambia la plantilla para todas.

**Estudio → Exámenes y notas**
- **Plan hasta el examen:** pon las horas que quieres para cada examen (salen del horario) y pulsa «Generar plan de estudio». Reparte bloques descontando clases y días de entreno; la víspera, solo esa asignatura. Si no da tiempo, te dice cuánto falta. Cada bloque de foco anotado tacha los bloques del día de esa asignatura.
- **Notas y créditos:** media ponderada, créditos aprobados y pendientes.

**Finanzas → Viajes y plazos**
- **Viaje:** elige la competición, pon el presupuesto por partidas y lo que reembolsa la federación. Enlaza los gastos (quedan como deportivos) y marca el reembolso cuando lo cobres.
- **Plazos:** inscripciones, licencia, becas; push N días antes.

**Ajustes**
- **Calendario:** «Incluir mis clases y exámenes» (solo la asignatura).
- **Restaurar una exportación:** solo en una cuenta vacía. Entran entrenos, recuperación, salud (se vuelve a cifrar), calendario, comidas, recetas, estudio y plazos. No entran finanzas, viajes, apuntes, planes importados ni vínculos.
- **Accesos directos:** mantén pulsado el icono de la app para ir a Sesión, Agua, Estudiar o Hábitos.

**Si eres entrenador/a:** en Mis atletas tienes la comparativa (carga 7 días, cumplimiento 14 días, mejor marca 30 días; cada dato solo si te dieron ese permiso) y «Comentar varias sesiones a la vez».

## Ajustes

Desde la v2.3 la página va ordenada en grupos con un índice arriba; las opciones son las mismas.

- **Seguridad:**
  - cambiar la contraseña o el email (cierra las demás sesiones);
  - «Cerrar sesión en todos los dispositivos».
- **Verificación en dos pasos:**
  - app de autenticación + 10 códigos de recuperación de un solo uso;
  - si pierdes el móvil y los códigos, el administrador puede desactivarla desde el servidor.
- **Mis reglas:** (v2.2: también volumen a alta velocidad, subida semanal de km y tope de saltos, según tu prueba; nunca cuentan lo importado de Strava) redondeo de kg, umbral de la serie de test y de los avisos (squeeze, talón, molestias, peso, % de grasa, tope de lanzamientos, horas entre sesiones de lanzamiento, VFC y vídeo). Vienen con valores genéricos: ponlos según tu plan.
- **Mi prueba:** también se pide al empezar; fija la disciplina principal, el PR de tiempo (series a mano) y el punto de partida del plan con IA.
- **Ejercicios propios:** en `/training/exercises` puedes borrar un ejercicio (y su vídeo) si no tiene series registradas.
- **Notificaciones:** resumen diario, informe semanal del coach, **aviso de inicio de sesión nuevo** y **recordatorios**: «mañana toca…» (a la hora que elijas), control del lunes y pesarse L-X-V. No llegan si ya lo has apuntado.
- **Calendario en el móvil:** ver Planificación.
- **Informe para la entrenadora:** elige el periodo (esta semana, la pasada o las últimas 4) y, si quieres, incluye tus molestias. Crea un enlace de solo lectura que **caduca a los 7 días** y se puede revocar: planificado frente a hecho, lanzamientos, mejores marcas y controles. Nunca incluye el ciclo, el peso, la VFC, las notas ni la nutrición.
- **Mi pista:** coordenadas de tu pista (temperatura, viento y lluvia de tus sesiones técnicas, de Open-Meteo) (el calentamiento cronometrado está en el modo competición, con bloques editables).
- **Entrenador / atletas:** si eres entrenador/a, «Ver y comentar las sesiones de tus atletas» abre **Mis atletas**: sus sesiones de 2 semanas y la próxima, y un hilo de comentarios en cada una. El atleta recibe un push y responde desde la sesión. Hace falta que te haya dado el permiso de **sesiones**.
- **Estado del servidor** (solo administración): versión, base de datos, migraciones, cola, planificador, espacio libre y última copia. Míralo después de cada actualización.
- **Actividad reciente:** inicios de sesión, cambios de contraseña, 2FA… (se guarda 180 días).
- **Entrenador / atletas:** invita a tu entrenador y elige qué puede ver (carga, sesiones, recuperación, planificación, informes) y si puede planificarte.
- **Tus datos:** exportar en JSON, CSV de entrenos y finanzas, y **borrar la cuenta** (definitivo).
  - **Exportar por módulos** (Ajustes → Tus datos → «Exportar mis datos», o **Privacidad y derechos → Exportar mis datos**): marcas qué módulos quieres (Entreno, Recuperación, Nutrición, Plan y calendario, Finanzas, Estudio, Entrenadora y comentarios, Clubes) y ves qué lleva cada uno. Tu cuenta va siempre.
  - **Lo cifrado no sale salvo que lo pidas:** ciclo, salud de la mujer, composición corporal (ISAK), bienestar y la nota/ubicación de «entreno sola». Si marcas «Incluir mis datos de salud cifrados», el archivo los lleva **sin cifrar**: guárdalo en un sitio seguro. Para una **copia con la que restaurar** en otra cuenta, márcalo.
  - **Solo lo tuyo:** de lo que escribió tu entrenadora solo queda que existe (fecha), sin su texto, nombre ni correo; de los clubes, tus membresías y tus cuotas.
  - Las exportaciones (JSON, PDF del manual, informes compartidos, informe de salud y calendario `.ics`) llevan el aviso de autoría; los CSV, no, para no romper las hojas de cálculo.

## Novedades de v2.8 (Estudio)
- **Resumir e Informe:** puedes corregir el texto antes de guardarlo; al guardar se mantiene el formato corto para TDAH.
- **Flashcards desde Resumir y desde el paquete de tema:** elige el mazo, mira cuántas tarjetas son nuevas y cuántas ya existían, y confirma. Las repetidas no se duplican.
- **Modo Juego:** «Reiniciar partida» (pide confirmación) y «Cómo se juega» para ver el tutorial cuando quieras.
- **Apuntes en proceso:** la lista se actualiza sola sin recargar toda la página.
