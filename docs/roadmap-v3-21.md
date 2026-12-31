# Roadmap v3.21 a v3.28

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

Encargo de la usuaria del 30/12/2026: ocho versiones seguidas, una por hilo y en orden. Una sesión nueva lee este fichero y el estado de los PR, y sigue por donde iba. Se actualiza en cada PR.

Marcas: `[x]` hecha · `[ ]` pendiente · `[-]` omitida (con su motivo).

## v3.21 · Fuerza
- [x] Superseries y circuitos
- [x] Tipos de serie: descendente, cluster y AMRAP
- [x] Calculadora de discos por lado, con mis discos y mi barra
- [x] Series de calentamiento por % de la carga
- [x] Series semanales por grupo muscular frente a la pauta
- [x] Todo funciona sin red (con el formulario abierto antes de perderla)

## v3.22 · Recuperación y general
- [x] Hábitos asociados con mi recuperación (cálculo local, sin IA, mínimo de días con y sin el hábito; «asociación», nunca «causa»)
- [x] Hora recomendada para acostarme según la deuda de sueño y la sesión de mañana
- [x] Número de avisos sin leer en el icono
- [x] Tareas que se repiten

## v3.23 · Finanzas
- [x] Metas de ahorro con fecha y cuota mensual
- [x] Saldo previsto a 30, 60 y 90 días con suscripciones, viajes y cuotas
- [x] Detectar suscripciones en los extractos y proponerlas
- [x] Evolución mensual del patrimonio
- [x] Gastos compartidos (quién debe a quién; solo apuntes, sin cobros)

## v3.24 · Estudio, tarjetas
- [x] Repaso con FSRS conservando el historial y las fechas actuales
- [x] Tarjetas con huecos
- [x] Tarjetas con partes tapadas de una imagen
- [x] Importar y exportar mazos de Anki

## v3.25 · Estudio y Nutrición
- [x] Escuchar el resumen con la voz del móvil
- [x] Mapa mental del tema
- [x] Describir una comida por voz o texto y revisar el borrador
- [x] Receta desde una foto
- [x] Despensa que descuenta de la lista de la compra
- [x] Avisos de alérgenos donde corresponda

## v3.26 · Clubes
- [x] Pasar lista con asistencia real y porcentaje
- [x] Eventos semanales repetidos
- [x] Aforo y lista de espera
- [x] Tablón de avisos sin respuestas
- [x] Coche compartido sin guardar direcciones particulares

## v3.27 · Atletismo
- [x] Talonamiento estructurado (carrera, marcas, viento)
- [-] Puntos World Athletics: omitidos. Las tablas son «©World Athletics» y prohíben reproducirlas o transmitirlas sin permiso escrito previo; meterlas (o una fórmula ajustada a ellas) en un repo público no está permitido.
- [x] Plan de viaje con cambio de huso
- [x] Superponer dos vídeos míos

## v3.28 · Vídeo con la entrenadora
- [x] Compartir un vídeo concreto y que pueda comentarlo: nunca por defecto, uno a uno, con consentimiento propio, revocable al momento, sin descarga, sin acceso del club ni de la IA y con prueba de aislamiento entre cuentas

## Decisiones tomadas sin preguntar

**v3.21**
- «Pauta» de series semanales = los rangos por objetivo y nivel que ya usa «Crear mi rutina», elegidos por la usuaria y con rangos propios opcionales por grupo. Sin elegir, no se compara.
- El grupo principal suma 1 y los de apoyo 0,5; los ejercicios sin grupo se nombran, no se reparten.
- La descendente continúa la serie anterior: suma tonelaje y carga (TSS), pero no otra serie. Descendente y cluster no estiman 1RM.
- «Sin red» = con el registro abierto antes de perder la cobertura. Abrir «+ Sesión» desde cero sin red sigue sin guardarse en el móvil: es la decisión de privacidad vigente de `public/sw.js`.

**v3.22**
- Asociación: un hábito del día D se compara con sueño, VFC, pulso en reposo y readiness de la mañana D+1, hasta 180 días; mínimo 7 días con y 7 sin (configurable 5–60). Se dice «se asocia» solo si la diferencia llega a media desviación típica.
- Hora de acostarse: hora de levantarse (la pone la usuaria; sin ella no hay recomendación) − (objetivo de sueño + parte de la deuda, con tope + extra si mañana hay sesión exigente o competición) − minutos en dormirse. Todo ajustable.
- El número del icono cuenta los avisos sin leer; en iPhone pide la app instalada y notificaciones permitidas.
- Al completar una tarea repetida nace la siguiente en el primer hueco futuro; desmarcarla retira la siguiente si no se ha tocado.

**v3.23**
- Metas: las aportaciones son apuntes propios, sin ligarlas a una cuenta ni crear transferencias. La cuota cuenta el mes en curso y el de la fecha.
- «Cuotas» del saldo previsto = cuotas de club pendientes. Las cuotas de las metas no salen de tu dinero: se enseñan como «sin tocar tus metas».
- El saldo previsto no estima ingresos ni gasto diario; los reembolsos de viajes se dicen aparte porque no tienen fecha.
- Detección: mismo comercio, ritmo semanal (4 cobros), mensual o trimestral (3) o anual (2) e importe parecido. Al aceptarla no se apunta sola, porque el cobro ya llega con el extracto.
- Patrimonio: el saldo inicial cuenta desde el primer movimiento de su cuenta, para que un extracto anterior al alta no salga en negativo.
- Gastos compartidos: las personas son nombres, sin cuenta. No crean movimientos en Finanzas. Corregir un gasto = borrarlo y apuntarlo otra vez.
- `TERMS_VERSION` sube a `2026-12-31`: se guardan nombres de otras personas.

**v3.24**
- FSRS-6 propio (sin dependencia), con los parámetros publicados y comprobado contra `ts-fsrs`. La migración no toca ninguna fecha: el estado SM-2 se convierte al repasar cada tarjeta. «Otra vez» sigue volviendo mañana, sin pasos de minutos.
- Antes solo se guardaba el último repaso, así que el historial completo (`FlashcardReviewLog`) empieza en esta versión.
- Huecos e imágenes: una nota y una tarjeta por hueco o zona. Editar conserva el progreso de las que siguen.
- Anki: `.apkg` nuevo y antiguo con el SQLite y el zstd de Node, sin dependencias. Entra texto plano y una imagen por cara; elipses y polígonos pasan a su rectángulo. No entran sonido, fórmulas dibujadas, etiquetas ni el historial de Anki (sí sus fechas).
- Solo la dueña exporta un mazo; quien lo tiene compartido lo repasa con sus imágenes.
- `TERMS_VERSION` no cambia: son apuntes de estudio, ya descritos en la política, y nada de esto va a la IA.

**v3.25**
- Escuchar y mapa mental salen del resumen ya generado, sin IA ni datos nuevos. El mapa es un árbol de ramas plegables (se lee a 390 px y con lector de pantalla), no un diagrama radial.
- Voz: se prefiere una voz española del propio aparato; si solo hay una en línea, se avisa.
- Comida descrita: la IA configurada (como la foto del plato); sin IA o si falla, lectura propia del texto que solo apunta los gramos dichos.
- Receta desde foto: solo IA local, como la receta desde texto. Vale una receta escrita o un plato (se marca como estimada).
- Despensa: cruce por nombre; descuenta solo si sabe los gramos; sin gramos solo avisa; no baja sola al cocinar.
- `TERMS_VERSION` sube a `2027-01-01`: descripciones de comidas y fotos de recetas pasan a la IA cuando la usuaria lo pide.

**v3.26**
- Semanales: cada semana es un evento propio (hasta 26) unido por una serie; editar afecta a uno. En «Clubes», «sin responder» cuenta solo el próximo de cada serie.
- Aforo solo cuenta atletas; el orden es el del «Sí». La cuota se apunta solo con plaza; la atleta ve su puesto, nunca nombres ni recuentos.
- Lista: desde el día del evento; porcentaje sobre las listas pasadas de los últimos 90 días; sin lista, «sin datos».
- Tablón sin respuestas y sin notificación; los últimos 30.
- Coche compartido: solo mayores de 18 (atleta sin fecha de nacimiento, no) y staff, para no abrir datos de menores; punto de encuentro de una lista cerrada, sin texto libre.
- `TERMS_VERSION` sube a `2027-01-02`: asistencia, espera, avisos y coche.

**v3.27**
- Talonamiento: solo para jabalina, longitud, triple, altura y pértiga; solo de la dueña. Resume la mediana de la salida por viento (a favor desde +1 m/s, en contra desde −1); no corrige ni estima.
- Cambio de huso: vive en el viaje (Finanzas), con zonas y horas que pone la usuaria. Camino corto entre husos; adelanta o retrasa como mucho 7 días antes; en destino ~1 h/día hacia el este y ~1,5 hacia el oeste (cifras orientativas del CDC). Sin consejos de melatonina ni medicación.
- Superponer: B se dibuja encima de A en un lienzo, con opacidad, posición y tamaño; no se guarda ni se exporta.
- `TERMS_VERSION` no cambia: datos de entrenamiento y horarios ya descritos, sin salud, sin terceros y sin IA.

**v3.28**
- Solo se comparte con quien tiene vínculo directo (1:1). Quien solo te lleva desde un club no aparece en la lista, tampoco con todos los permisos marcados.
- El consentimiento (`COACH_VIDEO`) se pide en cada vídeo y consta retirado al dejar de compartir el último. Romper el vínculo o mandar la sesión a la papelera deja de compartir, y no se recupera solo.
- La entrenadora ve el vídeo, la fecha y la disciplina; no la marca, las medidas ni los comentarios de otra entrenadora.
- Comentarios sin respuesta (nada de chat). Al dejar de compartir se quedan con la dueña del vídeo, que puede borrarlos.
- «Al momento»: el servidor corta en la siguiente petición y un vídeo ya abierto se cierra en 10 s como mucho. «Sin descarga»: sin botón, menú ni dirección que lo dé; grabar la pantalla no se puede impedir y se avisa antes de compartir.
- Atletas de 14 a 17 años: pueden compartir, como con el resto de permisos de la app, y el texto les pide hablarlo antes con su familia. **Pendiente de que lo confirme el abogado.**
- `TERMS_VERSION` sube a `2027-01-03`.
