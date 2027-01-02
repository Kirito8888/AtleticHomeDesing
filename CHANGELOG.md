# Cambios

Formato: una entrada por versión, lo más reciente arriba. Cómo actualizar el servidor entre versiones: [`manual_docker_debian.md` § 8](manual_docker_debian.md#actualizar-a-una-nueva-versión).

## Sin publicar: revisión del repositorio

Sin migración, variables ni dependencias nuevas; `TERMS_VERSION` sin cambios.

- **Avisos y tareas programadas:** si una tarea falla, las demás de esa hora se hacen igual. Antes un fallo cortaba el resto de la pasada.
- **Entreno sola, con aviso:** el aviso sale aunque no se puedan leer la nota o la ubicación; volver a invitar a un contacto que ya aceptó no lo desactiva, y un vínculo retirado necesita otra invitación.
- **Avisos pospuestos de salud:** por Telegram siguen llegando sin detalle, igual que el primero.
- **Informe semanal:** se genera también con tu servidor de IA, sin clave propia.
- **Fechas:** de madrugada, cuotas del club, composición corporal, menús, informes de salud, rutina y exportación ponían el día anterior.
- **Cita de hoy:** el recordatorio decía «Mañana» aunque fuera ese mismo día. Corregido también «sesiónes».

## v3.29.0 — Cuerpo 3D, catálogo de ejercicios y barra con discos (02/01/2027)

**Con migración** (`20290801080000_v3_29_features`, solo añade columnas a `Exercise`), una dependencia de producción nueva (`three`, MIT); sin variables nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-28-a-v3-29.md`.

- **Figura 3D:** gira con el dedo, tócala y dice el músculo. Hombre o mujer, y más detalle al ampliar. Si el móvil no puede con ella, sale la silueta de siempre.
- **Músculos por ejercicio:** principales en rojo y de apoyo en naranja, en la ficha, en el registro de fuerza y en el resumen de la sesión.
- **Carga por músculo** de 7 y 28 días frente a tu pauta (Rendimiento). Solo cuenta la fuerza.
- **Molestias sobre la figura:** toca la zona o la articulación. Los permisos y el consentimiento no cambian.
- **861 ejercicios del catálogo** con instrucciones, equipo, dificultad y otros nombres. Los tuyos y tu historial no cambian.
- **Buscador de ejercicios:** sin tildes, con otros nombres, por músculo, equipo y movimiento; primero los recientes y los tuyos. Las páginas pesan entre 3 y 11 veces menos.
- **Barra con discos dibujada** en el registro, el calentamiento, Mis RM y el plan del día, con tus discos o con unos de ejemplo.
- **Movimiento:** seis ejercicios sin carga se ven en marcha: sentadilla, flexiones, flexiones en pica, dominadas supinas, crunch y salto de tijera.
- **Arreglado:** el campo de peso cortaba los decimales de los números largos («162,5»).

## v3.28.1 — El título de la sesión ya no queda tapado (31/12/2026)

Sin migración ni variables nuevas.

- **Arreglado:** en el móvil, «Anotar dolor», «Editar» y «Borrar» tapaban el título del detalle de una sesión. Si no caben al lado, bajan a la línea siguiente. Vale para la cabecera de todas las páginas.

## v3.28.0 — Vídeo con la entrenadora (31/12/2026)

**Con migración** (`20290701080000_v3_28_features`, solo añade dos tablas), dos páginas nuevas (`/coach/videos` y el visor); sin variables ni dependencias nuevas. **`TERMS_VERSION` = `2027-01-03`:** la política de privacidad explica cómo se comparte un vídeo. Guía: `docs/migracion-v3-27-a-v3-28.md`.

- **Compartir un vídeo concreto:** en el intento, «Compartir». Nunca por defecto, uno a uno, con una casilla que nace sin marcar y solo con quien tiene vínculo directo contigo (el club no da acceso).
- **Comentarios en su momento:** tu entrenador/a lo ve a cámara lenta y comenta en un fotograma; tú tocas «Ir al…» y lo ves. Sin respuestas: no es un chat.
- **Revocable al momento:** «Dejar de compartir» corta el acceso y cierra el vídeo si lo tenía abierto (en 10 segundos como mucho). También desde Ajustes → Privacidad, todos de una vez; y al romper el vínculo, limitar el tratamiento o mandar la sesión a la papelera.
- **Sin descarga** para quien lo recibe. Nadie puede impedir que grabe su pantalla, y se dice antes de compartir.

## v3.27.0 — Atletismo (31/12/2026)

**Con migración** (`20290601080000_v3_27_features`, solo añade dos tablas y una columna), una página nueva (`/training/talonamiento`); sin variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-26-a-v3-27.md`.

- **Talonamiento:** tus carreras con sus marcas en metros y, cada vez que la usas, la salida, el viento y dónde cayó la batida; enseña la salida habitual con viento a favor, en contra o sin apenas viento (no corrige ni estima nada).
- **Cambio de huso:** en cada viaje, horarios de acostarte y levantarte antes de salir y al llegar, y cuánto te faltará por adaptar el día de la competición. Es una guía, no una pauta médica.
- **Superponer vídeos:** en «Comparar vídeos», B encima de A con transparencia, posición y tamaño.
- **Sin puntos World Athletics:** las tablas no permiten reproducirse sin permiso escrito.

## v3.26.0 — Clubes (31/12/2026)

**Con migración** (`20290501080000_v3_26_features`, solo añade); sin páginas, variables ni dependencias nuevas. **`TERMS_VERSION` = `2027-01-02`:** la política de privacidad explica la asistencia, la lista de espera, el tablón y el coche compartido. Guía: `docs/migracion-v3-25-a-v3-26.md`.

- **Pasar lista:** el staff marca quién vino desde el día del evento; porcentaje de los últimos 90 días (cada atleta ve solo el suyo).
- **Eventos cada semana** (hasta 26 seguidos, a la misma hora aunque cambie el horario); se borra uno o ese y los siguientes.
- **Aforo y lista de espera:** al liberarse una plaza entra quien lleva más tiempo esperando y recibe un aviso; la cuota solo se apunta a quien tiene plaza.
- **Tablón de avisos** del club: publica el staff; no hay respuestas.
- **Coche compartido** entre mayores de edad, con puntos de encuentro de una lista cerrada (no se guarda ninguna dirección).

## v3.25.0 — Estudio y Nutrición (31/12/2026)

**Con migración** (`20290401080000_v3_25_features`, solo añade una tabla); sin páginas, variables ni dependencias nuevas. **`TERMS_VERSION` = `2027-01-01`:** la política de privacidad explica las fotos y descripciones de comidas y recetas que mandas a la IA y el dictado del navegador, y al entrar se aceptan de nuevo las condiciones. Guía: `docs/migracion-v3-24-a-v3-25.md`.

- **Escuchar el resumen** de un tema con la voz del móvil: entero o solo «10 minutos», con pausa y velocidad.
- **Mapa mental** del tema, sacado del resumen (sin IA).
- **Describir una comida** dictando o escribiendo: sale un borrador que revisas antes de anotar. Sin IA, la app lee el texto sola (y solo apunta los gramos que digas).
- **Receta desde una foto** (de una receta escrita o de un plato), solo con la IA local; queda como borrador.
- **Despensa:** descuenta de la lista de la compra los gramos que ya tienes, y lo comprado se puede guardar en ella.
- **Alérgenos:** aviso en el borrador de la comida descrita, en la receta desde texto o foto y al escanear en el súper.

## v3.24.0 — Estudio: tarjetas (31/12/2026)

**Con migración** (`20290301080000_v3_24_features`, solo añade tres tablas, un tipo, columnas e índices) y una página nueva (`/study/cards/<mazo>`); sin variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-23-a-v3-24.md`.

- **Repaso con FSRS** en vez de SM-2: cada tarjeta vuelve según lo que te cuesta. Las fechas que ya tenías no se mueven; el cálculo nuevo entra al repasar cada una. Los botones dicen cuándo volvería, y puedes elegir cuánto quieres recordar (80–95 %).
- **Frases con huecos:** escribe la frase, selecciona la palabra y tápala. Cada hueco es una tarjeta.
- **Imágenes con partes tapadas:** tapa zonas con el dedo o con botones. Cada zona es una tarjeta.
- **Anki:** importa mazos `.apkg` (formato nuevo y antiguo), con tus fechas si quieres, viendo antes qué entra; y exporta los tuyos.
- **Ver tarjetas:** buscar, corregir y borrar las de un mazo.
- Desde ahora se guarda cada repaso, no solo el último.
- Las imágenes se guardan cifradas y sin metadatos, y cuentan en el espacio de los apuntes.
- El lector de pantalla ya lee la pregunta y la respuesta al repasar (antes solo decía «Pregunta»).

## v3.23.0 — Finanzas: metas, previsión y gastos compartidos (31/12/2026)

**Con migración** (`20290201080000_v3_23_features`, solo añade siete tablas, un tipo y tres índices) y tres páginas nuevas (`/finance/savings`, `/finance/forecast`, `/finance/shared`); sin variables ni dependencias nuevas. **`TERMS_VERSION` = `2026-12-31`:** la política de privacidad explica los nombres que apuntas en los gastos compartidos, y al entrar se aceptan de nuevo las condiciones. Guía: `docs/migracion-v3-22-a-v3-23.md`.

- **Metas de ahorro** con fecha: cuánto apartar cada mes y cuánto falta. Son apuntes, no mueven dinero.
- **Saldo previsto** a 30, 60 y 90 días con suscripciones, viajes y cuotas de club, y lo que queda sin tocar tus metas.
- **Suscripciones en los extractos:** los pagos que se repiten se proponen, y se añaden solo si los aceptas.
- **Patrimonio mes a mes,** con gráfica y tabla.
- **Gastos compartidos:** quién debe a quién, a partes iguales o a medida. Solo apuntes, sin cobros.
- El «Próximo» cobro de una suscripción sin apunte automático ya no se queda en una fecha pasada.
- **Dependencias:** `js-yaml` 4.3.2 → 4.3.3 (solo lock) por un aviso alto publicado con el PR abierto que rompía la CI (CVE-2026-162278).

## v3.22.0 — Recuperación y general (31/12/2026)

**Con migración** (`20290101080000_v3_22_features`, solo añade un tipo y cuatro columnas a las tareas) y una página nueva (`/recovery/habits`); sin variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-21-a-v3-22.md`.

- **Hábitos y recuperación:** cómo amaneces tras un día con cada hábito y sin él (sueño, VFC, pulso en reposo y readiness), con un mínimo de días en cada grupo. Es una asociación, calculada en el servidor y sin IA.
- **Hora de acostarse:** según a qué hora te levantas, tu objetivo y deuda de sueño y la sesión de mañana. Sale en Recuperación y en «Hoy».
- **Número en el icono** con los avisos sin leer, en la app instalada.
- **Tareas que se repiten:** cada día, semana, dos semanas o mes. Al completar una nace la siguiente.
- Los hábitos de «Hoy» ya tienen botones de 44 px en el móvil.

## v3.21.0 — Fuerza: superseries, discos y series semanales (30/12/2026)

**Con migración** (`20281201080000_v3_21_features`, solo añade un tipo y cuatro columnas vacías), sin rutas, variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-20-a-v3-21.md`.

- **Superseries y circuitos:** une un ejercicio al anterior. Al marcar «Hecha» te dice qué toca y el descanso solo arranca al cerrar la ronda. «Añadir ronda» suma una serie a cada ejercicio.
- **Tipos de serie:** descendente, cluster (bloques y pausa) y AMRAP. La descendente suma kilos, pero no cuenta como otra serie; ni ella ni el cluster entran en la 1RM estimada.
- **Discos por lado,** con tu barra y tus discos. Si el peso no sale, te da los dos más cercanos que sí.
- **Calentamiento por % de la carga,** con porcentajes editables y pesos que puedes cargar de verdad.
- **Series de la semana por grupo muscular** frente a la pauta que elijas, en el registro y en Rendimiento.
- **Ejercicios propios** con grupo muscular y tipo de carga.
- Todo funciona sin cobertura con el registro ya abierto.
- **Seguridad:** `ws` 8.23.4 (dependencia indirecta), por dos avisos de denegación de servicio.

## v3.20.0 — Google Drive se configura desde el panel (29/12/2026)

**Con migración** (`20281101080000_v3_20_features`, solo añade una tabla y un tipo de evento); sin dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-19-a-v3-20.md`.

- **Las claves de Google se escriben en *Administración → Copias de seguridad*,** con los pasos, los enlaces y la dirección de redirección lista para copiar. Ya no hay que tocar `.env.production` ni reiniciar.
- El secreto se guarda cifrado y no se vuelve a enseñar.
- **`GOOGLE_DRIVE_CLIENT_ID` y `GOOGLE_DRIVE_CLIENT_SECRET` (v3.19) dejan de usarse:** si las pusiste, escríbelas en el panel y bórralas del fichero.

## v3.19.0 — Copias cifradas a Google Drive (29/12/2026)

**Con migración** (`20281001080000_v3_19_features`, solo añade una tabla y dos tipos de evento) y dos variables opcionales (`GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`); sin dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-18-a-v3-19.md`.

- **Conectar Google Drive** en *Administración → Copias de seguridad*. Cada hora se sube lo que falte, tal como está: cifrado con age. Google no puede leerlo.
- **Comprobado:** cada fichero se compara con el del servidor (MD5) y se descarta si llegó dañado. La tarjeta dice qué copia es la más nueva que hay en Drive.
- **Permiso mínimo:** la app solo ve lo que ella sube, no el resto de tu Drive. El token se guarda cifrado.
- **Limpieza con los plazos del servidor.** Si dejan de llegar copias nuevas, no borra nada; y las tres últimas se quedan siempre.
- **Aviso por Telegram** (si está configurado) cuando lo que hay en Drive pasa de 48 horas.
- Los vídeos de lanzamientos siguen fuera de las copias.

## v3.18.1 — Medir en el vídeo: km/h y avisos más claros (28/12/2026)

Parche sin migración, rutas ni variables nuevas; `TERMS_VERSION` sin cambios.

- **Velocidad de salida también en km/h,** con su margen.
- **La horizontal y la escala se marcan en el fotograma de la suelta.** Marcadas lejos, la cámara tenía que estar quieta durante mucho más tiempo y casi nunca había resultado con el móvil en la mano.
- **Si el punto fijo se mueve, el aviso dice qué repetir.** Y aclara que la escala no son los metros del lanzamiento.

## v3.18.0 — Líneas y ángulo de salida en el vídeo (28/12/2026)

**Con migración** (`20280901080000_v3_18_features`, solo añade una columna), sin variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-17-a-v3-18.md`.

- **«Medir» en el visor de cada vídeo.** Dibujas líneas y ángulos de tres puntos sobre un fotograma, con lupa, arrastre fino, flechas de 1 px, deshacer y borrar.
- **Ángulo de salida:** marcas el mismo punto del implemento en 3 o más fotogramas tras la suelta. Se ajusta la trayectoria con todos, por tiempo real y con la gravedad en cuenta.
- **Velocidad,** solo si marcas una longitud real conocida en el plano del lanzamiento. **Jabalina:** actitud y ángulo de ataque con la punta y la cola en la suelta.
- **Todo lleva su margen al 95 %,** calculado con tu precisión (repites una marca), los puntos y los fps. Si falta un dato, si la cámara se movió o si el margen pasa de ±10°, se dice y no hay número. La pantalla explica la fórmula y lo que el margen no incluye.
- **Se guarda solo,** y solo las marcas: los resultados se recalculan. Solo lo ve la dueña, se borra con el vídeo y sale en la exportación.

## v3.17.0 — Comparar dos vídeos de lanzamientos (27/12/2026)

**Con migración** (`20280801080000_v3_17_features`, solo añade dos columnas), sin variables ni dependencias nuevas; `TERMS_VERSION` sin cambios. Guía: `docs/migracion-v3-16-a-v3-17.md`.

- **Comparar vídeos** (`/training/videos`, desde Entreno o desde «Comparar» en un intento): dos vídeos tuyos a la vez, de la misma sesión o de distintas, con fecha, marca, peso y tipo de lanzamiento, y filtro por implemento.
- **Alineados en la suelta:** la marcas una vez en cada vídeo, junto con los fps de grabación, y queda guardada. La sincronía va por tiempo real: un 60 fps y un 240 fps (también si el iPhone lo convirtió a cámara lenta) sueltan a la vez.
- **Un solo control:** reproducir, 1×, 0,5×, 0,25× y 0,1×, paso a paso y ajuste del desfase a mano. Si el móvil no puede con dos vídeos, avanzan a saltos sin separarse.
- Solo lo ve la dueña. La comparación no se guarda.

## v3.16.1 — Copias del servidor siempre cifradas (27/12/2026)

Parche sin migración, rutas ni variables nuevas; `TERMS_VERSION` sin cambios. Solo cambian scripts del servidor.

- **`backup-lifeos.sh` ya no copia en claro por descuido:** si no encuentra la clave pública (`BACKUP_AGE_RECIPIENT`, en el entorno o en `.env.production`) o falta `age`, falla y lo anota. Para copiar sin cifrar a propósito: `--sin-cifrar`. **Si tu cron copiaba sin clave, deja de copiar hasta que la pongas:** pruébalo con `--dry-run`.
- **`update.sh` hace lo mismo:** si no puede cifrar la copia previa, se para antes de cambiar nada. En una urgencia, `--sin-cifrar`. La primera actualización a esta versión aún usa el `update.sh` antiguo; el bloqueo empieza en la siguiente.
- **`doctor.sh --ops` avisa** de volcados de la base de datos sin cifrar y de claves privadas age guardadas en el servidor. No borra nada ni enseña la clave.
- **Manual:** se retira el consejo de verificar las copias desde el cron, que obligaba a dejar la clave privada en el servidor.

## v3.16.0 — Vídeo de lanzamientos (27/12/2026)

**Con migración** (`20280701080000_v3_16_features`, solo añade una tabla), sin variables nuevas. **`TERMS_VERSION` sube a `2026-12-28`.** Guía: `docs/migracion-v3-15-a-v3-16.md` (**hay que subir el límite del proxy a 64 MB**).

- **Vídeo en cada intento de técnica:** eliges un vídeo del móvil, marcas inicio y fin, y se sube solo ese trozo. El corte se hace en tu navegador sin recodificar: mismos fps y calidad, también con el HEVC del iPhone. Si no se puede cortar, no se sube nada.
- **Visor** a 1×, ½, ¼ y ⅛, y fotograma a fotograma con los tiempos reales del vídeo.
- **Límites:** un vídeo por intento, 60 MB por trozo y 1 GB por persona, con contador.
- **Privado:** cifrado en disco, sin sonido, y solo lo ves tú. Ni entrenadora, ni club, ni enlaces, ni IA.
- **Fuera de las copias de seguridad.** Si falta tras restaurar, sale «vídeo no disponible».
- **Editar una sesión no pierde ni cambia el vídeo:** los intentos conservan su identificador. Si quitas el intento, el vídeo queda «sin intento» para asignarlo o borrarlo.
- **Dependencia nueva:** `mediabunny` 1.66.8 (MPL-2.0), que solo se descarga al abrir un vídeo.

## v3.15.1 — Imagen con parches al día y dependencias (27/12/2026)

Parche sin migración, rutas ni variables nuevas; `TERMS_VERSION` sin cambios.

- **Imagen publicada:** la caché de la CI reutilizaba la capa de parches del sistema, así que el servidor descargaba una imagen sin los más recientes. Ahora la fecha forma parte de esa capa, y cada lunes se republica con los parches de la semana.
- **Imágenes de migraciones y de copias:** se actualizan y se escanean igual que la web. La de migraciones ya no lleva `npm` (solo lanzadores para lo instalado).
- **Arreglado:** la imagen de la web llevaba dentro el código fuente del proyecto. No contenía claves, pero no hacía falta. La compilación termina sin avisos.
- **CI:** una prueba del calendario fallaba por azar cuando un identificador contenía «99».
- **Dependencias:** Next 16.5.3 y el resto de menores que proponía Dependabot; llaves de acceso (`@simplewebauthn`) 14.2.0. `npm audit` a 0.

## v3.15.0 — Consentimiento de salud y textos legales (27/12/2026)

Sin migración ni variables nuevas. **`TERMS_VERSION` sube a `2026-12-27`.** Guía: `docs/migracion-v3-14-a-v3-15.md`.

- **Consentimiento de salud de verdad:** se pide aparte, con el texto completo y una casilla sin marcar, antes de guardar el primer dato. Sin él el servidor no guarda recuperación, lesiones, dolor, ciclo, medidas, alergias ni lo que llega de Apple Salud. Antes la app lo anotaba sola, y en Recuperación ni eso.
- **Retirarlo borra** toda la salud guardada (Ajustes → Privacidad y derechos). Entrenos y comidas se quedan.
- Lo anotado sin red no se pierde si falta el consentimiento: espera a que decidas.
- **Hoja informativa para atletas sin cuenta** (`/legal/fichas`), enlazada al crear la ficha.
- **Política y condiciones:** 14 años sin excepciones; se nombran Telegram, los servicios de notificaciones, la segunda cookie técnica, las copias externas y las notas privadas de profesional.
- Registro de actividades y evaluación de impacto puestos al día, con los huecos que solo puede rellenar quien administra.

## v3.14.0 — Copias de seguridad desde el panel (26/12/2026)

Sin migración ni variables obligatorias; `TERMS_VERSION` sin cambios. **Cambia `docker-compose.yml`** (la web monta la carpeta de copias en solo lectura). Guía: `docs/migracion-v3-13-a-v3-14.md`.

- **Administración → Copias de seguridad:** lista las copias cifradas del servidor y permite descargarlas para guardarlas fuera. Solo administración con segundo factor; cada descarga queda en la actividad y avisa.
- La pantalla recuerda qué más hace falta para recuperarlo todo: la clave privada de age y `.env.production`.
- **Seguridad:** si el JavaScript de la página no llegaba a cargar, el formulario de entrada enviaba el email y la contraseña en la URL. Ahora todos los formularios con contraseñas van por POST, con una prueba que lo vigila.
- El servicio de copias escribe cada fichero con otro nombre hasta que está completo: ya no se puede descargar ni enviar una copia a medias.

## v3.13.1 — Avisos de alérgenos al repetir y copiar (26/12/2026)

Parche sin migración, rutas ni variables nuevas; `TERMS_VERSION` sin cambios.

- **Alérgenos:** avisan también «Repetir de ayer» y copiar tomas (a hoy, a otro día y con varias seleccionadas). Informan; nunca bloquean. Mover no avisa: no añade nada nuevo.
- **Arreglado:** al elegir un alimento de «Recientes», la ficha decía «Sin datos de alérgenos» aunque el alimento sí los tuviera, incluso si contenía uno de tu lista.
- **Arreglado:** «Añadir → Menús guardados» se abría en «Recientes» si había alimentos recientes.
- Dependencias de desarrollo: `parse5` 8.1.1 (GHSA-wp8c-jm64-5g84); no llega a producción.

## v3.13.0 — Suite de entrenadora: reclamar la ficha (26/12/2026)

Bloque E10 de `docs/roadmap-entrenadora.md`. **Con migración aditiva:** `20280601080000_v3_13_features` (tabla `ManagedClaim` y columna `ManagedFee.claimedAlias`). Guía: `docs/migracion-v3-12-a-v3-13.md`. Sin dependencias ni variables nuevas. **`TERMS_VERSION` sube a `2026-12-26`:** todas las cuentas vuelven a aceptar las condiciones.

- «Pasar a tener cuenta» en la ficha: enlace de un solo uso (7 días de partida, 14 como mucho), que se puede anular. Funciona aunque el registro esté cerrado, solo para esa ficha y siempre con rol de atleta.
- La atleta crea su cuenta en `/reclamar`, hereda su histórico o lo borra entero, y elige qué ve su entrenadora. Recuperación y nutrición nacen sin marcar y piden su propio consentimiento. Edad mínima, 14 años, comprobada con la fecha de nacimiento.
- Las notas de la ficha se borran (con aviso antes de crear el enlace). Las cuotas se quedan con la entrenadora, con el alias, y salen en la exportación de la atleta.
- Borrar una ficha y reclamarla a la vez ya no puede acabar borrando la cuenta de la atleta.

## v3.12.0 — Suite de entrenadora: seguimiento, panel y cuotas (25/12/2026)

Bloques E6, E8 y E9 de `docs/roadmap-entrenadora.md`. **Con migración aditiva:** `20280501080000_v3_12_features` (solo la tabla `ManagedFee`). Guía: `docs/migracion-v3-11-a-v3-12.md`. Sin dependencias ni variables nuevas; `TERMS_VERSION` sin cambios.

**E6 · Seguimiento de las fichas sin cuenta**
- «Por anotar» en la ficha: hecha con su RPE en 2 toques, no hecha en 1. Duración y nota, en «Seguimiento».
- Página «Seguimiento»: cumplimiento de 4 semanas, carga (PMC), marcas y tests de rendimiento.
- La comparativa de `/coach` junta atletas con y sin cuenta, también en el móvil.
- **Cambia:** en esa comparativa, una sesión «no hecha» cuenta en contra del cumplimiento, como en el plan. Antes se excluía y saltarse sesiones subía el porcentaje.

**E8 · Panel de la entrenadora**
- «Para revisar» en «Mis atletas»: planes que acaban en 7 días o menos, atletas sin plan y calendario conjunto de competiciones (60 días).
- Aviso de fichas sin registro en los días que tú elijas; sin configurar no avisa.
- Acceso desde «Hoy» para entrenadoras, sin consultas nuevas (`docs/rendimiento-v3-12.md`).

**E9 · Cuotas de las fichas**
- Apunte por ficha (concepto, importe, vencimiento, pagada o pendiente), sin cobro, y resumen mensual.
- «Pasar a Finanzas» prepara un ingreso en borrador; solo se guarda al aceptarlo, una vez por cuota y sin el alias.
- Las cuotas salen en la exportación de la ficha y se borran con ella.

## v3.11.0 — Suite de entrenadora: RGPD, plan y entrega de las fichas (25/12/2026)

Bloques E11, E4 y E5 de `docs/roadmap-entrenadora.md`. **Con migración aditiva:** `20280401080000_v3_11_features` (solo la tabla `PlanShare`). Guía: `docs/migracion-v3-10-a-v3-11.md`. Sin dependencias ni variables nuevas; `TERMS_VERSION` sin cambios.

**E11 · RGPD de las fichas sin cuenta**
- Desde la ficha: descargar todo (JSON y CSV de sesiones y plan), limitar el tratamiento (art. 18) y borrar de verdad escribiendo el alias. El borrado no pasa por la papelera.
- «Mis atletas» avisa de las fichas archivadas hace más de los meses que tú elijas. Sin plazo configurado no avisa; nunca borra sola.
- **Arreglado:** una sesión de una ficha aceptaba molestias (dato de salud); los menús de una ficha ignoraban la limitación del tratamiento.
- **Cambia:** una entrenadora con fichas (archivadas incluidas) no puede eliminar su cuenta hasta exportarlas o borrarlas. Antes fallaba con un error genérico.

**E4 · Planificaciones por atleta**
- PDF «día a día», Word o JSON directamente en la ficha, con aviso si el fichero puede llevar el nombre real (y un campo opcional para buscarlo, que no se guarda).
- Crear un plan a mano, copiar una semana tipo o un plan tuyo, elegir versión, añadir competiciones y aplicar el afinamiento, todo en la ficha.
- «Planificar varios» mezcla atletas con y sin cuenta. El borrador de una ficha lo activas tú; el de una atleta con cuenta sigue activándolo ella.
- **Arreglado:** un borrador copiado a una ficha no se podía activar por ninguna vía, y contaba como «plan activo» en la lista.

**E5 · Entrega a la atleta**
- PDF y hoja para imprimir con el alias.
- Enlace de solo lectura que se abre sin cuenta y calendario `.ics`: 30 días de partida y 90 como mucho, revocables, hasta 5 por ficha. Sin datos de salud ni borradores.

**Sin conexión**
- **Arreglado:** en la página «Sin conexión», «Reintentar» no hacía nada si faltaba su JavaScript en la caché, y la página no volvía sola al recuperar la red. Ahora es un enlace, el service worker guarda sus ficheros y la página se recupera cuando el servidor responde.

**Operación:** `doctor.sh` comprueba que los enlaces públicos con un token inventado den 404 (los nuevos y los que ya había).

## v3.10.3 — Alérgenos donde faltaban y gasto de sesión coherente (24/12/2026)

Parche. **Sin migración** (la última sigue siendo `20280301080000_v3_8_features`).

- **Aviso de alérgenos en comidas favoritas, recurrentes y foto del plato.** Mismo criterio que al anotar un alimento: avisa y nunca bloquea. En los recurrentes sale en el borrador y al pulsar «Anotar»; en la foto, en cada ingrediente. Sin datos (producto sin alérgenos declarados, algo anotado a mano o sin coincidencia en el catálogo) dice «Sin datos de alérgenos», nunca «sin alérgenos». Se calcula al leer con tu lista, que sigue cifrada, no se envía a la IA y no la ve nadie más.
- **Gasto de sesión: los tres caminos descuentan lo mismo.** El factor de actividad del día ya cuenta los minutos de la sesión como actividad ligera. Las kcal del reloj o anotadas ya restaban esa parte; las estimadas con frecuencia cardiaca (Keytel) y con MET, no. Ejemplo: 70 kg, hombre de 30 años, basal 1700 kcal, factor 1,45, sesión de 60 min → se restan (1,45 − 1) × 1700/1440 × 60 = 31,9 kcal:

  | Sesión | Antes | Ahora |
  |---|---|---|
  | 520 kcal del reloj | 488 | 488 |
  | FC media 150 (Keytel) | 782 | 751 |
  | Fuerza sin FC (MET 5) | 280 | 248 |

  **Qué vas a notar:** en días con sesiones sin kcal de reloj (también las planificadas), el gasto y el objetivo del día bajan un poco. Un factor de calibración aceptado antes se calculó con las cifras antiguas: la siguiente propuesta puede ser algo más alta. La disponibilidad energética no cambia.
- **Dependencias con aviso alto** (publicado con el PR abierto; `npm audit` de producción rompía la CI): `es-toolkit` 1.52.0 → 1.54.0 (la usa `recharts`) y `mysql2` 3.24.5 → 3.27.0 (override; la trae `prisma`, Atlenza usa PostgreSQL). Sin saltos de versión mayor.

## v3.10.2 — Aislamiento probado, papelera en la rotación y verificación de copias (21/12/2026)

Parche de seguridad y operación. **Sin migración** (la última sigue siendo `20280301080000_v3_8_features`).

- **Aislamiento entre cuentas probado en las 51 rutas con id que quedaban pendientes** (nutrición, recuperación, vínculos con la entrenadora, informes de salud, finanzas, estudio, entreno y planificación). Otra atleta y una entrenadora sin vínculo reciben 403/404 en todos los métodos, con y sin `?athleteId=`, sin ningún dato ajeno en la respuesta; lo de la dueña no cambia ni se copia a otra cuenta. No había ninguna fuga. La lista de rutas pendientes queda vacía y una ruta nueva con id tiene que probarse antes de entrar.
- **Finanzas: marcar un plazo como hecho volvía a fallar (400).** La casilla manda solo `{ done }` y el servidor exigía el formulario entero. Arreglado; lo encontró la batería nueva.
- **«Volver a cifrar» incluye los justificantes de movimientos que están en la papelera.** Antes, un justificante restaurado tras rotar la clave y quitar `DATA_ENCRYPTION_KEY_PREVIOUS` no se podía abrir.
- **`verify-backup.sh` entiende las copias del servicio `backup` de compose** (`db-*.dump.age`, `pg_dump -Fc` cifrado con age): las descifra con `BACKUP_AGE_IDENTITY`, comprueba el catálogo y, con `--restore-test`, las restaura en una BD temporal. Sin `BACKUP_DIR`, lo lee de `.env.production` (y si no, busca en `./backups` y en `/var/backups/lifeos`). Antes daba «no hay copias» aunque las copias existían. Guía en `docs/servidor-backups.md`.

## v3.10.1 — Rotación de claves completa (18/12/2026)

Parche de seguridad. **Sin migración** (la última sigue siendo `20280301080000_v3_8_features`; en `schema.prisma` solo cambia un comentario).

- **«Volver a cifrar» ahora recorre todas las tablas cifradas.** Antes se saltaba nueve: marcadores y valores de biometría (NC9), alergias y notas de la profesional (NC14), zonas, síntomas y control de la mañana (AT5), dolor de sesión (AT6) y los tokens de Strava. Tras rotar la clave y quitar `DATA_ENCRYPTION_KEY_PREVIOUS`, esos datos habrían quedado ilegibles. **Si ya rotaste la clave con una versión anterior y aún tienes la `_PREVIOUS` puesta:** actualiza, vuelve a pulsar «Volver a cifrar» y solo entonces quítala.
- Un test (`src/lib/security/rotate-coverage.test.ts`) falla si una columna cifrada del esquema (comentario `// cifrado` o nombre `*Sealed`) no está en `rotate.ts`, así que una tabla nueva no puede volver a quedarse fuera.
- `docs/seguridad-incidentes.md`: no quitar las `*_PREVIOUS` si alguna línea dice «sin poder abrir».

## v3.10.0 — Seguimiento del atleta IV: rendimiento y deuda (18/12/2026)

Agrupa los bloques AT12, AT13, AT13b y AT14. **Sin migración** (la última sigue siendo `20280301080000_v3_8_features`; guía en `docs/migracion-v3-9-a-v3-10.md`). Sin funciones nuevas para la usuaria: lo que cambia es velocidad, seguridad de sesión y mantenimiento.

**Rendimiento (medido con `scripts/dev/perf.sh`, informe `docs/rendimiento-v3-10.md`)**
- **Medir (AT12):** TTFB, FCP, carga, JS por ruta y sentencias SQL de «Hoy», `/training`, `/recovery` y `/nutrition` a 390 px, dos pasadas.
- **«Hoy» (AT13):** 123 → 96–99 sentencias SQL al pintar en el servidor (memo por petición de las lecturas repetidas).
- **JS de cliente (AT13):** `zod` fuera de las cuatro páginas (−32–35 KB por la red cada una).
- **Prefetch sin lecturas de `User` (AT13b):** el proxy solo comprueba firma y caducidad; la revocación (cerrar todas las sesiones, suspensión, cuenta borrada) se comprueba en el layout, las páginas y la API. Lecturas de `User` por visita 35/46/29/15 → 5/2/2/2; consultas de la visita a `/training` 85–88 → 41.
- **Sin mejora de tiempo medible en el contenedor** (en el ruido); en el servidor real y en móvil es [Suponiendo].

**Arreglos**
- «Reintentar» tras un fallo de página vuelve a pedirla al servidor (antes solo repintaba).
- Coste conocido de AT13b: tras cerrar todas las sesiones o una suspensión, el inicio de sesión ya no te devuelve a la página donde estabas.

**Mantenimiento (AT14)**
- `e2e.sh` con grupos por versión (`v3.7`, `v3.8`, `v3.9`, `v3.10`); un test impide que una suite nueva se quede fuera de `all`.
- Convención de migraciones escrita (`docs/arquitectura.md` § Migraciones) y vigilada: las cerradas llevan su sha256 en `prisma/closed-migrations.json` y no pueden cambiar.
- PDF probado sin navegador (`lib/study/pdf-print.ts`): `npx vitest run` ya no necesita Chromium; el render real sigue en E2E.
- `npm audit` a 0 (producción y desarrollo): `typescript-eslint` 8.71 → 8.76 (solo desarrollo). Política en `docs/arquitectura.md` § Cadena de suministro.

**Otros**
- `TERMS_VERSION` sin cambios (`2026-12-14`): no cambia el tratamiento de datos.
- `e2e.sh all` incluye `e2e:sesion`.
- **Pendiente:** el texto legal sigue provisional.

## v3.9.0 — Seguimiento del atleta III: plan, exportación y competiciones (17/12/2026)

Agrupa los bloques AT9, AT10 y AT11. **Sin migración** (la última sigue siendo `20280301080000_v3_8_features`; guía en `docs/migracion-v3-8-a-v3-9.md`).

**Funciones**
- **Plan en JSON (AT9):** formato versionado `atlenza-plan` v1 (`docs/formato-plan-json.md`) por el mismo camino que PDF y Word: vista previa con días cambiados, kg antes → después con la RM actual y versión; claves desconocidas o campos inválidos rechazan el fichero con la ruta del campo; lo hecho nunca se toca.
- **Exportar la semana (AT10):** `GET /api/training/week/export` en markdown o JSON (`atlenza-plan` v1 parcial + registro, reimportable sin pérdidas en lo planificado); salud solo con `sensitive=1`; aviso de autoría en los dos formatos.
- **Condiciones para competir (AT11):** reglas `compete-pain`, `compete-phase` y `compete-criteria` (sin valores por defecto) → «Puedes / No todavía / Falta dato» en «Hoy» y en la cuenta atrás; nunca bloquea.

**Otros**
- Importación de CIQUAL 2025: ya no confunde `alim_grp` con `alim` y reconoce los nombres de energía (Jones) y folatos.
- **Fin del congelado (Puerta 0.1):** E4–E10 de la Suite de entrenadora vuelven a la cola; E11 sigue antes de cargar fichas reales.
- `TERMS_VERSION` sin cambios (`2026-12-14`): no cambia el tratamiento de datos.
- `e2e.sh all` incluye `e2e:plan-json` y `e2e:competir`.
- **Pendiente:** el texto legal sigue provisional.

## v3.8.0 — Seguimiento del atleta II: controles diarios (14/12/2026)

Agrupa los bloques AT5, AT6, AT7a, AT7b y AT8. **Con migración aditiva:** `20280301080000_v3_8_features` (`BodyZone`, `MorningSymptom`, `MorningCheck`, `SessionPain`, `ProgressPhoto`, `TrainingSession.closedAt`, `BodyMeasure.sealed`; guía en `docs/migracion-v3-7-a-v3-8.md`).

**Funciones**
- **Control de la mañana (AT5):** zonas y síntomas propios (cifrados, días elegidos, sin valores por defecto), VFC por series (media en `hrvRmssdMs`), sin red por la bandeja.
- **Cierre de sesión (AT6):** sRPE, RIR del plan, lanzamientos y dolor en tres momentos (durante, a la hora, día siguiente), cifrado; avisos opt-in con horas de silencio; alimenta el escalón de vuelta (AT2).
- **Domingo (AT7a):** perímetros y pliegues cifrados (lo antiguo en claro se cifra), fotos de progreso cifradas con tope en Ajustes, tendencia semanal; solo la dueña.
- **Ajuste de kcal por medidas (AT7b):** regla `measure-adjust` → borrador con «Aceptar», topes fijos y menores solo mantener.
- **«Hoy» del atleta (AT8):** acciones ordenadas por estado, un solo botón relleno.

**Otros**
- `TERMS_VERSION` = `2026-12-14` (zonas, dolor de sesión, medidas y fotos cambian el tratamiento: todas las cuentas vuelven a aceptar); política de privacidad y texto de `COACH_RECOVERY` actualizados.
- `e2e.sh all` incluye `e2e:manana`, `e2e:cierre`, `e2e:domingo` y `e2e:hoy-atleta`.
- **Pendiente:** el texto legal sigue provisional (revisión por abogado).

## v3.7.0 — Seguimiento del atleta I: reglas, lanzamientos, vuelta y fuerza (13/12/2026)

Agrupa los bloques AT1a, AT1b, AT3, AT2 y AT4. **Con migración aditiva:** `20280201080000_v3_7_features` (tabla `AthleteRule`, enum `ThrowKind`, `TechnicalAttempt.kind|implementWeightG`, `TechnicalSession.quickCounts`) y una conversión de datos idempotente de los umbrales que habías cambiado a mano (guía: `docs/migracion-v3-6-a-v3-7.md`).

**Funciones**
- **Mis reglas (AT1a–AT1b):** los avisos (dolor, peso, VFC, lanzamientos, kilómetros, monotonía, sueño…) son reglas tuyas, **sin ningún valor por defecto: sin regla activa no hay aviso**. Editor en Ajustes → «Mis reglas», alta desde el catálogo con campos vacíos y desactivada, e importar/exportar JSON con vista previa (`docs/formato-reglas-json.md`). Los umbrales que habías cambiado a mano se convierten en reglas activas; el resto no se crea. La entrenadora solo ve el título público del aviso, y los de dolor solo con tu consentimiento de recuperación.
- **Conteo de lanzamientos (AT3):** tipo de lanzamiento (completo, aproximación, de pie, calentamiento, técnica), peso por intento y recuento rápido. Tú eliges qué cuenta para el tope; sin configurar se suma todo y no se evalúa ningún tope. El desgaste del material cuenta todo.
- **Vuelta por escalones (AT2):** cada fase del protocolo puede llevar tope de lanzamientos, intensidad máxima y «avanzar tras N sesiones sin dolor». La app propone subir, repetir o bajar con el motivo; **la fase solo cambia al pulsar «Aceptar»** (antes se derivaba de los criterios marcados). Con protocolo activo mandan los topes de su fase.
- **Fuerza (AT4):** columna «RIR plan/hecho», regla `rir-deviation` que propone los kg de la próxima sesión como borrador (nunca escribe tu RM ni el plan), redondeo de la RM «al más cercano» o «hacia abajo» y semanas de test de RM.

**Otros**
- `TERMS_VERSION` sin cambios (`2026-12-07`): no cambia el tratamiento de datos.
- Aviso único en «Hoy» («Tus avisos ahora son reglas») para cuentas anteriores al 12/12/2026.
- `e2e.sh all` incluye `e2e:reglas`, `e2e:lanzamientos`, `e2e:vuelta` y `e2e:fuerza`.
- **Pendiente:** el texto legal sigue provisional.

## v3.6.0 — Nutrición completa (03/12/2026)

Agrupa las versiones 3.4, 3.5 y 3.6 (bloques NC1–NC14, NE3). **Con migraciones aditivas:** `20271101080000_v3_4_features`, `20271115080000_v3_4_nc10a`, `20271201080000_v3_5_features` y `20280101080000_v3_6_features` (guía: `docs/migracion-v3-3-a-v3-6.md`).

**Funciones**
- **Diario y alimentos (NC1–NC3):** más de 30 nutrientes por alimento con «sin datos» (nunca 0), hidratos netos según la UE, hora de la toma, copiar/mover/borrar varias tomas con deshacer, un único menú «Añadir», alimentos de laboratorio (ANSES-CIQUAL y USDA, con atribución), alimentos propios completos, foto de la etiqueta y receta desde texto con la IA local.
- **Análisis (NC4–NC6, NE3, NC10a):** objetivos por nutriente (EFSA por sexo), informe de 7 días e historial, gráficos personalizados, puntuaciones y «ricos en X», báscula separada del ISAK y disponibilidad energética.
- **Disponibilidad energética, «lo que te queda hoy» y desplazamientos (NE3, sin migración):** nueva página `/nutrition/disponibilidad` (media de 7 días con la masa libre de grasa del ISAK o, si no, de la báscula marcada como aproximada; umbrales 40/45/30 editables; solo para ti); bloque «Lo que te queda hoy» que recalcula los macros que faltan y compensa la grasa de más con hidratos sin bajar de tu mínimo del día; desplazamientos en bici o coche como factor de actividad por día (no como sesión); y las kcal del reloj ya no cuentan dos veces la actividad diaria de esa hora (una sesión de 500 kcal en una hora suma ≈ 470 al objetivo). `/recovery/women` usa las mismas kcal de sesión.
- **Báscula separada del ISAK (NC10a):** la grasa y la masa magra de tu báscula (Zepp → Apple Salud) se importan por el Atajo o `export.xml` solo como datos de recuperación, con avisos de conflicto si ya las anotaste a mano. Nunca van a tu composición corporal ISAK ni al basal mientras tengas un ISAK de ≤ 90 días. La disponibilidad energética usa ahora tu ISAK y, sin él, la báscula marcada como aproximada. Nueva gráfica «% de grasa por fuente»: ISAK como puntos y báscula como media de 7 días con banda de ±2 puntos.
- **Hábitos (NC7–NC8):** recurrentes como borrador, ayuno (solo mayores de 18) con aviso fijo, plantillas de dieta y barreras del peso objetivo.
- **Biometría y Apple Salud (NC9–NC10):** marcadores propios cifrados, pasos, glucosa con unidad explícita, sueño y energía de Apple.
- **Asesor (NC11):** consejos por reglas, redacción con la IA local solo sobre agregados, tendencias de 4 semanas e informe PDF.
- **Profesional (NC12–NC14):** ámbito «Nutrición» con consentimiento expreso, vista de solo lectura, compartir alimentos y recetas por copia, menús que llegan como borrador y se aceptan por días, **alergias e intolerancias cifradas con aviso al anotar, en recetas, en el plan y en los menús (visibles para la profesional solo con un permiso aparte) y notas privadas de la profesional** que la clienta no ve y no salen en ninguna exportación.

**Otros**
- `TERMS_VERSION` = `2026-12-07` (todas las cuentas vuelven a aceptar condiciones).
- **Pendiente:** el texto legal sigue provisional; podría exigirse dar acceso a la clienta a las notas privadas (art. 15), pendiente del abogado. Plantillas de comida, recurrentes y foto del plato aún sin aviso de alérgenos.

## v3.3.0 — Energía y macros, y fichas de atletas sin cuenta (01/12/2026)

**Con migración aditiva:** `20271001080000_v3_3_features` (columna `User.managedById` con `onDelete: Restrict` y tabla `ManagedAthlete`).

**Funciones**
- **Energía y macros (NE):** Nutrición → «Gasto» calcula tu basal (con la masa magra de tu último ISAK si tiene ≤ 90 días, o con peso, talla, edad y sexo) y el objetivo de cada día = basal × actividad + las kcal de tus sesiones. Macros por reglas, por % o por g/kg. Sin IA; si falta un dato dice cuál. La calibración solo cambia con «Aceptar».
- **Plan de macros por días (NE2):** cada día con cada macro en mínimo, gramos, g/kg, kcal o %; bajo el mínimo avisa y deja; si las kcal no cubren los mínimos, suben. Todo en % o «sin resto» disponibles desde el estado por defecto.
- **Fichas de atletas sin cuenta (E1–E3):** la entrenadora lleva a atletas que no tienen cuenta con un alias, año o categoría, disciplina, grupo y notas (nunca nombre real, email, teléfono ni salud). Cartera única en `/coach/athletes` con cuentas y fichas, búsqueda, filtro por grupo, estado del plan y archivadas aparte. Permiso: planificación, carga, sesiones e informes; nunca recuperación, y una ficha archivada es solo lectura.
- **Importar un Word de mesociclo en la ficha (E4, parcial):** lee las tablas de series, reps, RIR, descanso y tempo; la cabecera con el nombre no se importa. Siempre queda como borrador.

**Otros**
- **Arreglo del cierre:** el campo «kcal del reloj» del formulario de sesión pasa a «Más detalles»; a la vista empujaba el temporizador de descanso bajo la cabecera al llegar al final de la página (`e2e:v210a`).
- CI más rápida (de ~17–20 min a ~8–9 min) y `cross-spawn` 7.1.2 (dependencia transitiva, en el lock) por un aviso de `npm audit`.
- **Pendiente para versiones siguientes:** resto de E4 (PDF en la ficha, plan manual y plantilla, listas mixtas), E5–E11 (entrega a la atleta, seguimiento, panel, cuotas, paso a cuenta, respuesta por enlace y **RGPD de las fichas: exportar y borrar**). **Hasta E11 no se deben cargar datos reales de atletas sin cuenta.**

**Verificación del cierre:** vitest 302 ficheros / 2172 tests, `e2e.sh all` (65/65), Semgrep (0 hallazgos), licencias (372), `npm audit` (0), contraste de tokens y `test-migration.sh` (antes = después, esquema idéntico a `schema.prisma`).

## v3.2.0 — Entreno sin red, clubes con eventos, gasto adaptativo y rediseños (25/11/2026)

**Con migración aditiva:** `20270901080000_v3_2_features` (tablas `OrgEvent` y `OrgEventResponse`, enum `RsvpAnswer`, `OrgFee.eventId`, y `clientKey` único por usuaria en `Macros` y `HydrationLog`). Hay que actualizar con `update.sh`. Pasos en [`docs/migracion-v3-0-a-v3-2.md`](docs/migracion-v3-0-a-v3-2.md). Sin dependencias ni variables nuevas.

**Funciones**
- **Entreno sin red (J):** las series de fuerza, tomas de comida, agua y hábitos se guardan en una bandeja local con dueña y se reenvían al volver la red sin duplicar; borrador del formulario de sesión (24 h) con «Recuperar / Descartar»; «Salir» borra bandeja y borradores. Arreglo: dos guardados a la vez daban 500 al recalcular la carga.
- **Eventos del club (P, Q):** el staff crea eventos; cada atleta responde sí/no/quizá en un toque y solo ve lo suyo; el resumen con nombres es del staff. Un «sí» a un evento con importe apunta una cuota pendiente (sin cobro). Recordatorio único a quien no ha respondido (9–21 h de Madrid, sin importes ni nombres), resumen de recuentos al staff y los eventos salen en el `.ics` y en «Añadir al calendario».
- **Gasto adaptativo (M):** `/nutrition/gasto` estima tu gasto con comida y peso (4 semanas), sin IA y con «Aún calibrando» si no hay datos; propone un ajuste semanal con topes de seguridad que solo se aplica si aceptas.
- **Exportación guiada (N):** eliges módulos en Ajustes → Privacidad; lo cifrado (ciclo, salud de la mujer, ISAK, bienestar) solo sale si lo marcas y nunca hay datos de terceras personas. Pie de autoría en manual PDF, informes, `.ics` y JSON.
- **Estudio (K):** tope diario de repasos de flashcards y «Crear flashcards» desde el resumen del tema.
- **Rediseños (I, L, O, N, K):** Entreno (sesión con «Más detalles» plegado, «¿Por qué?» en cada número de Rendimiento), Nutrición («+ Alimento» con Menús · Recientes · Buscar), Clubes (tarjeta «Ahora»), Finanzas y Estudio (tarjeta «Ahora toca»): una acción principal por pantalla, detalle plegado y objetivos táctiles ≥ 44 px.
Alternativa a los Atajos de iOS (que en iOS 27 no ofrecen una acción fiable para leer entrenos): el `export.xml` de Salud se lee en el navegador y se importa desde Ajustes → Apple (o desde Recuperación).

- **Entrenos** (`<Workout>`, con o sin `WorkoutStatistics`; km/m/mi, kcal/kJ, FC media y máxima) → **bandeja de borradores** de Entreno: nada entra en el diario sin aceptar; lo importado no llega a la IA, la entrenadora, el club, el informe ni el `.ics`. Reimportar no duplica.
- **Por día:** sueño, FC en reposo, **VFC SDNN** (no rMSSD) y peso, con las mismas reglas que el Atajo: lo vacío se guarda, lo igual se conserva y lo que difiera de lo que anotaste **no se pisa** (aviso en Recuperación).
- **Selector «Desde»** (por defecto, últimos 30 días) y vista previa antes de importar. El fichero no se sube: solo salen los totales diarios y el resumen de cada entreno.
- **Arreglos:** antes `/api/recovery/import/days` **sobrescribía** lo anotado a mano y el sueño solapado (reloj + iPhone) se contaba dos veces; ahora usa el servicio de Apple Salud y une los intervalos.
- `doctor.sh`: `POST_ONLY_API` suma `/api/training/apple-fitness/import` y `/api/recovery/import/days`.

**Verificación del cierre:** vitest 294 ficheros / 2080 tests, `e2e.sh all`, Semgrep (0 hallazgos), licencias (372), `npm audit` (0), contraste de tokens y `test-migration.sh` (antes = después, esquema idéntico).

## v3.0.1-preview — Apple Fitness y Apple Salud (22/11/2026)

**Con migración aditiva:** `20270801080000_v3_1_features` (tablas `PersonalToken`, `ExternalWorkout`, `HealthSyncConflict`, `AppleDelivery`; columnas `TrainingSession.kcal`, `RecoveryMetrics.hrvSdnnMs` y `healthSync`, `ExternalWorkout.activityType`). Aunque el número sea de parche, **hay que actualizar con `update.sh`** (aplica la migración). Pasos en [`docs/migracion-v3-0-a-v3-0-1.md`](docs/migracion-v3-0-a-v3-0-1.md). Los rediseños de verticales (bloques I–Q) siguen pendientes.

**Apple Fitness (Bloque A)**
- Los entrenos del reloj llegan por `POST /api/training/apple-fitness` con un **token personal** (Ajustes → Apple Fitness; en la base solo queda su hash; revocable). Caen en una **bandeja de borradores** en Entreno: nada entra en el diario sin aceptar. «Crear aparte» o «Completar» (solo rellena huecos de una sesión propia).
- Aislamiento como Strava: lo importado de Apple no llega a la IA, la entrenadora, el club, el informe ni el `.ics`.

**Apple Salud (Bloque B)**
- `POST /api/recovery/apple-health` (mismo token) guarda sueño, VFC, FC en reposo y peso por día. Vacío → se guarda; igual con tolerancia → se conserva; distinto de lo anotado → **no se pisa** y se abre un aviso de conflicto que se resuelve en Recuperación. La VFC de Apple es SDNN y se guarda aparte de la RMSSD.

**Calibración y diagnóstico (Bloque C)**
- Unidades explícitas (kcal/kJ, m/km/mi, h/min/s, kg/g/lb, lpm, ms) y números con coma o punto de miles; un número sin unidad se toma en la unidad del campo, nunca se adivina. Instantes con o sin zona (sin zona = hora de Madrid); el sueño cuenta para el día en que te despiertas.
- Deporte: fuerza → Fuerza, HIIT/cruzado → Mixto, resto → Pista (nunca Técnica).
- Diagnóstico en Ajustes (último envío y última prueba, solo recuentos y nombres de campo), «Probar envío» con un payload sintético y `?dryRun=1` en los dos endpoints.

**Operación y CI**
- `effect` 3.22.5 por `overrides` (aviso de `npm audit`; quitar cuando Prisma lo suba). E2E `v15` acepta migraciones de cualquier versión mayor; Ajustes no comparte `code.break-all` con el secreto 2FA.
- `doctor.sh`: `EXPECTED_MIGRATION` pasa a `20270801080000_v3_1_features`; `PRIVATE_API` suma las rutas GET de Apple (`/api/training/apple-fitness/pending`, `/api/settings/apple-fitness/token`) y nace `POST_ONLY_API` (`/api/training/apple-fitness`, `/api/recovery/apple-health`, `/api/settings/apple-fitness/test`): un GET sin sesión da 405 y el doctor no escribe. `selftest.sh` ampliado.

## v3.0.0-preview — Núcleo de v3.0 (18/11/2026)

**Sin migraciones ni cambios de esquema** (la última sigue siendo `20270701080000_v2_9_features`). Versión **preview**: el núcleo de v3.0 está completo; los rediseños de verticales (bloques I–Q de `docs/roadmap-v3-0.md`) quedan para v3.1. Pasos para el servidor en [`docs/migracion-v2-11-a-v3-0.md`](docs/migracion-v2-11-a-v3-0.md). **Variables:** `STAFF_2FA_REQUIRED_FROM` (crítica para `doctor.sh`), `TRUSTED_PROXY_HOPS` y `AUTH_SECRET` obligatoria en producción.

**Seguridad y privacidad**
- **2FA para ADMIN y COACH** con fecha de corte `STAFF_2FA_REQUIRED_FROM`; `TRUSTED_PROXY_HOPS` fija qué entrada de `X-Forwarded-For` es la IP.
- **Recuperación y lesiones con entrenadora o club = salud (art. 9):** `RECOVERY` nunca nace marcado y exige el consentimiento `COACH_RECOVERY`; edad mínima 14 años; condiciones re-aceptadas (`TERMS_VERSION` 2026-11-14).
- **Control de acceso y abuso:** límite de escrituras por usuaria (600 / 10 min), pruebas de aislamiento entre cuentas para las rutas con id y varias correcciones menores de acceso.
- **SSRF:** las URL de proveedores se resuelven una vez y se conecta a esa IP; caché privada del navegador con caducidad de 24 h y purga al cerrar sesión.
- **Cadena de suministro:** acciones de CI fijadas por SHA, informe de CSP y prueba de arquitectura (la IA no importa salud cifrada).
- **Avisos de autoría y uso no comercial** idénticos en `LICENSE`, `README`, `NOTICE` y la interfaz (texto legal provisional, pendiente de abogado).

**Accesibilidad (WCAG 2.2 AA)**
- Suite `e2e:a11y` (axe en 10 rutas × claro, oscuro y alto contraste), contraste de tokens comprobado en la CI, texto que escala, movimiento reducido, foco visible y no tapado.
- Gráficos con resumen en texto y tabla; avisos anunciados; declaración en `/legal/accesibilidad`: **parcialmente conforme**. La prueba con lector de pantalla real está pendiente.

**Diseño y producto**
- **Hoy:** portada con una acción principal y su «Por qué», registro rápido (serie, toma, agua, gasto) a 390 px.
- **Navegación por intención** y barra móvil configurable (o sugerida por el uso); «Atlenza IA» pasa a Estudio y la IA se rotula donde actúa.
- **Nutrición:** macros por tipo de sesión y día de la semana, con objetivo manual por fecha.
- **Entreno:** importación de historial desde Excel/CSV con recálculo único de carga.

**Operación**
- `next` 16.4.3 → 16.4.6 (aviso moderado de `npm audit` en `use cache`; la app no usa esa función).
- `doctor.sh`: `STAFF_2FA_REQUIRED_FROM` pasa a clave crítica (vacía = ERROR); rutas nuevas `/legal/accesibilidad`, `/api/training/history-import/template` y `/api/coach/recovery-consent`; `selftest.sh` ampliado.

## v2.11.0 — Finanzas, práctica y optimizaciones (12/11/2026)

**Sin migraciones ni cambios de esquema** (la última sigue siendo `20270701080000_v2_9_features`; `git diff -- prisma` vacío desde v2.10.0). Pasos para el servidor en [`docs/migracion-v2-10-a-v2-11.md`](docs/migracion-v2-10-a-v2-11.md).

**Estudio**
- **Práctica guiada de ejercicios:** `/study/modules/[id]/practice`. Genera 3 o 5 ejercicios solo desde tus apuntes (modo «Del profesor» o «Nuevos parecidos»), con pistas progresivas; «Corregir» da veredicto, comentario línea a línea y código corregido. No ejecuta código; la tanda vive en el navegador.
- **Fecha de examen sugerida (B2, N11):** si la asignatura no tiene fecha, se propone el examen del horario que coincide por nombre; «Usar fecha» o «Ignorar».

**Finanzas**
- **Editar transferencias y asientos partidos (B1, N6):** cambia importes, cuentas, categorías y notas sin añadir ni quitar líneas; el asiento debe cuadrar (Σ = 0).
- **Archivar cuentas (B1, C4):** el servidor rechaza (409) apuntes, ediciones e importaciones en cuentas archivadas; las suscripciones de esas cuentas se saltan. El saldo total sigue contándolas.
- **Atajos de categorías (B2, N10):** hasta 6 chips por tipo con las categorías más usadas en 90 días.

**Rendimiento y robustez**
- **Cola de PDF acotada (B3, O17):** un turno, máx. 3 en espera y 45 s; si no, 503 «generador ocupado».
- **Refresco por zonas (B3, O16):** Finanzas (inicio e historial) y Nutrición (día) recargan solo su zona con un `GET` JSON en vez del RSC global (p. ej. 7 → 0 peticiones RSC al añadir un gasto).
- **B4-A:** el precaché del service worker solo guarda `/training/<id>` y `/planning/plan/<id>` (caché `lifeos-v4`, S2); prueba del alta de llaves de acceso (S3); `flushMetrics` incremental (720 → 0–1 sentencias, O21); muestreo de fragmentos en SQL (6 000 000 → 39 000 caracteres leídos, O20).
- **B4-B:** presupuesto de temporada y viajes sumados en SQL (O22), vista previa de asignación en paralelo (O23), cuota de subida de apuntes sin carrera (O25).
- **Omitidos con motivo:** O19 (sin embeddings con `LOCAL_AI_ONLY`), O24 (los prompts estáticos no llegan a los 1 024 tokens cacheables).

**Cierre**
- `fast-xml-parser` 5.11.2 → 5.12.0 (aviso de `npm audit`, GHSA-474x-hrwr-fgx4).

## v2.10.0 — Entreno (11/11/2026)

**Sin migraciones ni cambios de esquema** (la última sigue siendo `20270701080000_v2_9_features`). Pasos para el servidor en [`docs/migracion-v2-9-a-v2-10.md`](docs/migracion-v2-9-a-v2-10.md).

**Entreno**
- **Precarga y descanso automático en fuerza (B1, N8):** al añadir un ejercicio salen las series de su última sesión completada como referencia; no se guardan hasta pulsar «Hecha». «Hecha» arranca el descanso con el de esa serie (15–600 s) o con tu preferencia.
- **Frases explicativas (B2, N9):** una línea que explica la disposición (readiness) y el PMC en `/recovery`, Inicio y `/training/performance`, sin IA y sin citar ciclo ni composición corporal. Arreglo de ámbito: `GET /api/training/pmc` sin permiso de recuperación ya no devuelve VFC, sueño, FC en reposo ni agujetas.
- **Editar todas las semanas y citas en la IA de planificación (B3, N7):** «Aplicar a todas las semanas» en el editor de día, con vista previa y confirmación (las series viajan como diferencia, se saltan días con sesión hecha, 409 si cambiaron tras la vista previa). El prompt de `/planning/ai` incluye dosis por objetivo y nivel con citas con DOI; el plan solo cita lo que la IA citó.

**Nutrición**
- **Menús con nombre por toma:** pestaña «Menús» en «+ Alimento» (primero los de la toma elegida); reutiliza las plantillas de v2.9, solo cambia el vocabulario.
- **Recientes / Habituales:** accesos rápidos a los alimentos más usados en 30 días, con tu cantidad habitual. Sin esquema ni ruta nueva.

**También en esta versión**
- CI: imagen fijada a `ubuntu-24.04` (ubuntu-latest pasó a 26.04 y `apt` no resolvía) y `scripts/ci/apt-install.sh` con reintentos. Tests de integración: sufijo `testStamp()` en vez de `Date.now()` (carreras entre ficheros en paralelo).

## v2.9.0 — Datos entre dispositivos e índices (10/11/2026)

**Una migración aditiva:** `20270701080000_v2_9_features` (extensión `pg_trgm`, 3 tablas nuevas, columnas opcionales e índices; sin `DROP` ni cambios de tipo). Se aplica una vez con `prisma migrate deploy` (lo hace `update.sh`). Pasos para el servidor en [`docs/migracion-v2-8-a-v2-9.md`](docs/migracion-v2-8-a-v2-9.md).

**Composición corporal (ISAK)**
- **Registro (v2.9 A):** `/nutrition/composition` (enlazada desde «Cocina») guarda mediciones ISAK a mano o importando CSV/JSON con vista previa; somatotipo Heath-Carter y 4 masas (De Rose-Guimarães) calculados siempre en el servidor. Tabla `BodyComposition` **cifrada**; nunca va a la IA, al coach, al informe semanal ni al `.ics` (lo vigila `isak-isolation.test.ts`).
- **Gráficas (v2.9 B):** somatocarta con trayectoria, desglose de las 4 masas con variación frente a la medición anterior y evolución de peso/grasa/músculo con tabla alternativa.

**Estudio**
- **Histórico en tu cuenta (B2, N3):** los intentos de «Evaluar nivel» y las sesiones de micro-pasos terminadas se guardan en la BD (`StudySelfTestAttempt`, `StudyMicroSession`) y se ven igual en el móvil y en el ordenador. Lo que había solo en el navegador se importa una vez y no se borra hasta que el servidor confirma; reenviar no duplica.
- **Ruta priorizada → plan del día (B3, N4):** «Planificar en el calendario» en la asignatura reparte la ruta en bloques de estudio (`StudyPlanBlock` con asignatura y tema) respetando entrenos, clases y lo ya planificado. Siempre borrador + «Aceptar e incorporar al plan»; `/planning?day=…` muestra «Estudio del día».
- **Un solo temporizador (B4):** el de micro-pasos anota cada foco terminado como `StudySession` de la asignatura (sin duplicar si se reintenta; cola local si falla la red) y añade «Foco libre (sin IA)». Se retira el Pomodoro: `/study/focus` pasa a «Horas de estudio» y el atajo del manifest es «Estudiar». Los focos de 45/50 min ya no existen (máximo 30).

**Rendimiento (B1: O10, O11, O13)**
- Índices en `SessionComment(athleteId)` y `(authorId)`, `SecurityEvent(createdAt)`, `NotificationLog(sentAt)` y GIN trigram en `FoodProduct(name)` y `(brand)`. `EXPLAIN ANALYZE` sobre una BD temporal con **datos sintéticos** (no de producción): comentarios 4,6 → 0,2 ms; purga de `SecurityEvent` 10,2 → 0,06 ms; purga de `NotificationLog` 15,8 → 0,02 ms; búsqueda local de alimentos 82 → 0,3 ms. Con las tablas reales, aún pequeñas, Postgres puede seguir eligiendo el escaneo secuencial.

**También en esta versión**
- Nutrición: plantillas de tomas habituales por toma (Sheet de guardado y «Cargar plantilla»).
- Entreno: mapa corporal de molestias rediseñado (silueta anatómica, escala de dolor, un área por lado).
- Operaciones: `snapshot.sh --before` quita también las extensiones que crea la migración (sin eso la prueba habría ocultado el `CREATE EXTENSION`); los tests de límite por IP esperan al corte de la ventana.

## v2.8.0 — Estudio sin fricción (09/11/2026)

Sin migraciones de base de datos ni cambios en el esquema. Pasos para el servidor en [`docs/migracion-v2-7-a-v2-8.md`](docs/migracion-v2-7-a-v2-8.md).

**Estudio**
- **Editar antes de guardar (N1):** el resultado de **Resumir** y el del **Informe** se pueden corregir antes de guardarlo como apunte; al guardar se vuelve a imponer el formato TDAH y los límites.
- **Flashcards desde Resumir y desde el paquete de tema (N2):** eliges el mazo, ves cuántas tarjetas son nuevas y cuántas duplicadas y confirmas; nada se crea sin confirmar y no se duplican anversos ya existentes.
- **Modo Juego (N5):** «Reiniciar partida» (con confirmación) borra el progreso en el navegador y en el servidor, y el tutorial «Cómo se juega» se puede abrir cuando quieras.

**Rendimiento (O8, O9)**
- **Sondeo ligero de `/study` (O9):** mientras se procesan apuntes ya no se repinta la página entera cada 3 s; `GET /api/ai/documents/status` hace **1 consulta** (máx. 50 apuntes propios), solo con la pestaña visible, y se refresca la página una sola vez al terminar.
- **Resumen diario en lote (O8):** el aviso diario consulta las alertas de cargos con **3 consultas fijas** para todas las personas (antes 1 + 3 por persona: 19 con 6 personas, 64 con 21).

**Pruebas y operaciones**
- Se incorpora `e2e:noeval` a `e2e.sh all`; sin cambios de interfaz ni de IA aparte de lo anterior.

## v2.7.0 — IA local y optimizaciones de backend e IA (06/11/2026)

Sin migraciones de base de datos. Detalle para el servidor en [`docs/migracion-v2-6-a-v2-7.md`](docs/migracion-v2-6-a-v2-7.md).

**IA local**
- **Servidor de IA local primero:** con `LOCAL_AI_BASE_URL` (y opcionales `LOCAL_AI_KEY`, `LOCAL_AI_MODEL`, `LOCAL_AI_TIMEOUT_MS`) Atlenza usa antes un servidor compatible con OpenAI de tu red (p. ej. llama.cpp); si no responde, vuelve a la IA de siempre. Atiende de una petición en una.
- **`LOCAL_AI_ONLY=true`:** solo IA local, nunca otro proveedor (ni la clave guardada ni `GEMINI_API_KEY`); sin embeddings (los apuntes se buscan por texto); si el local está apagado, la IA responde «no disponible». «Guardar y probar» otra IA queda bloqueado. Ajustes → IA y «Privacidad e IA» dicen con veracidad a dónde va el texto.
- **Paquete de tema con IA local:** la generación puede durar hasta 2 h (antes caducaba a los 60 min), sin pausa entre partes con el local; si la IA devuelve JSON roto tras 3 intentos, la parte queda «Parcial». Tope recomendado: ~50 000 caracteres de apuntes por tema.
- **Fotos grandes:** las imágenes de más de 5 MB se reducen en el servidor (JPEG ≤ 2048 px) antes de ir a la IA local; la foto de la comida admite hasta **10 MB** (antes 4). Una imagen dañada da un error claro sin tumbar nada.

**Estudio**
- **Apuntes en DOCX** (Word, ≤ 15 MB) por el mismo camino que PDF y PPTX: encabezados, listas y tablas; un documento protegido con contraseña o dañado se rechaza al subirlo.

**IA: tiempos y rendimiento (O3, O18)**
- Un corte por tiempo de la IA ya no se reintenta como si fuera saturación: da **504 `ai_timeout`** a la primera. Peor caso de una petición: de ~371 s a ~161 s; de un paquete de tema con IA externa: de ~4,4 h a ≤ ~75 min (cálculo con las constantes, no medido en red real).
- Cada parte del paquete tiene un presupuesto de 8 min; una saturación solo se repite si llega rápido (< 15 s).
- El cliente de IA se reutiliza entre peticiones (se renueva al guardar o borrar una credencial).

**Backend (O4, O5)**
- **Carga de entrenamiento una vez:** restaurar una copia, importar de Strava o un CSV de VFC recalculan carga y readiness **una sola vez** y en lote. Consultas: recálculo con 10 sesiones 128 → 9, VFC de 30 días 155 → 6, Strava con 10 actividades 953 → 82. Tras Strava los valores de CTL/ATL/TSB pueden diferir en 0,01 (ya no se redondea a mitad de cadena).
- **Extracto bancario en lote:** importar un extracto cuesta 8 operaciones de base de datos sea cual sea su tamaño (antes ~5 por línea) y es **atómico**: si una línea falla, no se importa ninguna. Los duplicados se detectan igual que antes.

**Privacidad (S1)**
- Una entrenadora con permiso de informes pero **sin** permiso de recuperación ya no ve sueño, VFC ni FC en reposo en el **texto** del informe semanal (resumen, hallazgos, recomendaciones), ni en informes guardados antes ni al generarlos ella: el modelo no recibe esos datos y lo que devuelve se sanea. Si ella regenera una semana, ese informe queda sin análisis de recuperación hasta que la atleta lo regenere.

**Datos y operaciones**
- Sin migraciones. Variables nuevas, todas opcionales: `LOCAL_AI_BASE_URL`, `LOCAL_AI_KEY`, `LOCAL_AI_MODEL`, `LOCAL_AI_TIMEOUT_MS`, `LOCAL_AI_ONLY`. Dependencias nuevas: `mammoth` (DOCX) y `sharp` declarada (ya venía con Next).
- Licencias: `third-party-notices.mjs` admite expresiones SPDX con `OR` si alguna alternativa está admitida.

## v2.6.0 — Estudio: paquete de tema y optimizaciones de backend (03/11/2026)

**Estudio** (`/study/modules/[id]`)
- **Paquete de estudio por tema (IA):** de los apuntes de un tema (PDF, **PPTX**, TXT o Markdown) salen un **resumen por prioridad** («Cae seguro» · «Probable» · «Si sobra tiempo»: conceptos de ≤ 4 viñetas, comandos con opciones/error típico/rutas, tablas comparativas, trampas, mnemotecnias, «Errata» del temario, «si solo tengo 10 minutos» y autoevaluación de 10 preguntas + 2 prácticos con las soluciones aparte) y el **banco de preguntas del Modo Juego**. La IA devuelve JSON, nunca HTML: se valida con un esquema, cada elemento lleva una cita literal de tus apuntes y los comandos/opciones deben aparecer en ellos (si no, se descartan).
- **Generación por partes y en segundo plano:** primero el resumen y luego un lote de preguntas por parte del texto; cada lote se valida y, si falla, se reintenta enviándole los fallos. Si un lote no sale, el paquete queda «Parcial» y «Reintentar lo que falta» solo rehace eso. Ante el límite por minuto del nivel gratuito de Gemini espera y repite (`STUDY_PACK_MIN_INTERVAL_MS` opcional).
- **«¿Cómo es tu examen?»:** antes de generar, por asignatura: teórico y/o práctico × test y/o desarrollo, pesos a mano (opcional), minutos y nº de preguntas. Condiciona qué se genera y cómo se compone el Jefe y el examen final.
- **Modo Juego:** preguntas de **desarrollo** (te autocorriges con una rúbrica; ≥ 60 % de puntos clave acierta), **«⚖️ Mi comando también vale»** y pantalla de **Apelaciones**, tutorial «Cómo se juega», **Examen final cronometrado** (nota sobre 10, sin vidas ni pistas, subnotas teoría/práctica, historial y mejor nota) y **Reiniciar**. Si el tema tiene paquete, el juego sirve esas preguntas sin llamar a la IA.
- **Progreso en tu cuenta:** el avance del juego se guarda en el servidor (con control de versión entre dispositivos) además de en el navegador; al abrir en un dispositivo nuevo se recupera, y si ya tenías progreso local se une sin perder nada.
- **PPTX:** las presentaciones se leen diapositiva a diapositiva, en el orden de la presentación y con las notas del orador.

**Datos y operaciones**
- Migraciones de la v2.6 (aditivas): `20270601080000_v2_6_features` (índice de texto en apuntes) y `20270602080000_v2_6_study_pack` (`StudyTopicPack`, `QuestProgress` y `StudyModule.examFormat`; idempotente). Detalle y reparación en [`docs/migracion-v2-5-a-v2-6.md`](docs/migracion-v2-5-a-v2-6.md).
- Gemini: tiempo máximo por petición (120 s) en el SDK. Variable nueva opcional `STUDY_PACK_MIN_INTERVAL_MS`; no hay claves nuevas (usa `GEMINI_API_KEY`/`GEMINI_CHAT_MODEL` o la IA propia de cada usuaria).
- Gemini, respuestas cortadas o vacías (RECITATION, SAFETY, MAX_TOKENS): antes daban texto vacío sin reintento y la parte se perdía; ahora se detecta el motivo, se reintenta pidiendo citas más cortas y se amplía el límite de salida del paquete. También se reintenta cuando el proveedor está saturado (503 «high demand»).
- Herramientas de desarrollo: `snapshot.sh --before` admite varias migraciones y reconoce `IF NOT EXISTS`; `e2e.sh all` incluye `v25l` y `v25o`.

## v2.5.0 — finanzas en el móvil, estudio con TDAH y Modo Juego, rutinas con ciencia y seguridad (25/10/2026)

**Finanzas** (todo pensado para 390 px)
- **Inicio de Finanzas más corto** (`/finance`): balance neto, tarjetas de cuenta y últimos movimientos. Presupuestos, flujo, emergencia, suscripciones, temporada y reglas pasan a `/finance/more`; no se quita ninguna función. Crear una cuenta es un solo paso (tipo + saldo inicial opcional) y, si no hay categorías, se crean 9 básicas.
- **Registro rápido:** Gasto | Ingreso arriba (la transferencia queda como enlace secundario) y **selector de cuenta o tarjeta de un toque**, con saldo, que recuerda la última cuenta usada en ese dispositivo.
- **Historial** (`/finance/history`): todos los movimientos, más recientes primero y agrupados por mes, con filtros por tipo, cuenta, mes o rango de fechas. Cada movimiento se puede **editar** (importe, cuenta, categoría, fecha, tipo) o borrar con confirmación; saldos y balance se recalculan al instante. Las transferencias y aperturas no se editan.
- **Presupuestos mensuales** (`/finance/budgets`): selector de mes, barra con el reparto del gasto por categoría, aviso al llegar al umbral (80 % por defecto) y «Excedido en X» al pasarse, y «Fijar límite» para categorías sin presupuesto. Cambiar un límite **no reescribe los meses pasados**. Los presupuestos semanales/anuales siguen en `/finance/more`.

**Estudio** (`/study`)
- **Resumir:** «Resumen TDAH» (idea en una frase, secciones cortas, bloques de ≤ 120 caracteres con ideas fuerza en negrita y «Recuerda») y «Esquema visual» (árbol de 3 niveles, plegable) a partir de un apunte, un tema o un texto. Solo usa tu texto. **No guarda nada** hasta que confirmas; entonces crea un apunte nuevo (el original no cambia). Los límites de formato se aplican en el servidor aunque la IA devuelva párrafos largos. Se apoya en principios generales de carga cognitiva y legibilidad; no hay ensayos que validen un formato concreto para TDAH.
- **Informe TDAH:** mapa por temas (🔴 cae seguro / 🟡 probable / ⚪ secundario, con minutos), plan de ataque por nota/minuto (calculado, no lo decide la IA), desglose, chuleta, autoevaluación de los 🔴 y repaso de los últimos 10 minutos. Solo con las fuentes («NO ESTÁ EN LAS FUENTES» si falta); viñetas de ≤ 15 palabras.
- **Pasos:** divide un apunte, tema o texto en 4–6 micro-pasos de 5–15 min con temporizador (10/2, 15/3, 20/5), vista enfocada y sin puntos ni rachas. Vive en el navegador y no anota horas de estudio.
- **Asignaturas (Modo Juego):** agrupan apuntes y temas, con fecha de examen y prioridad por tema. El «Modo preparación» reordena según los días que quedan: si cabe, por prioridad; si no, por más nota por minuto, y lo que no llega queda al final, marcado, sin quitar temario.
- **Evaluar nivel (Modo Juego):** test de autoevaluación sobre los apuntes de la asignatura (6, 8 o 12 preguntas, paso a paso), con soluciones citadas de tus apuntes y una nota estimada /10 que dice qué falta para el 10 (prioriza 🔴). No guarda nada en el plan; el último intento se queda en este navegador.
- **Manual práctico en PDF:** genera un manual A4 de «recetas» (pasos, comandos, comprobar en verde, fallos en rojo, datos clave en amarillo) con código `[A1]`, pestañas de color por sección, índice por tareas e índice alfabético con la página exacta (se maqueta dos veces para medirla). Se descarga directamente; no se guarda en el servidor. **Necesita Chromium en el servidor: ya va en la imagen, que pesa más.** Sin él responde 503.
- **Cuota de 5 GB y medidor:** tope de 5 GB de apuntes por atleta (413 con mensaje claro al pasarse) y barra de uso. `UPLOAD_QUOTA_MB` solo puede bajar el tope; por defecto pasa de 200 a 5120. Un `.env` que conserve `UPLOAD_QUOTA_MB=200` sigue limitando a 200 MB.

**Rutinas y planificación**
- **Varios espacios a la vez** (pista + gimnasio…) en «Crear mi rutina» y «Crear mi planificación», con ajuste opcional por día. El material de cada día es la unión de sus espacios más tu lista global. Cambiar el sitio de un día también admite varios espacios.
- **Prescripción con ciencia citada:** series semanales, repeticiones, RIR y descanso según objetivo (fuerza, hipertrofia-salud, resistencia muscular) y nivel. Cada fila lleva «Por qué estas series» y el plan lista sus referencias (DOI verificados). El borrador de rutina se **edita día a día**; sigue sin escribirse nada en el plan hasta «Activar».
- **«¿Cómo fue la semana?»** ya no cambia el plan al enviarla: propone cambios y solo se aplican con «Aplicar cambios» (si el plan cambió entretanto, avisa en vez de pisarlo).
- `/coach/multi` propone como inicio hoy si es lunes y, si no, el próximo lunes, y avisa de los días que quedan fuera.

**Privacidad**
- Quien administra la plataforma ya no se salta vínculo, ámbito ni art. 18 al ver datos de una atleta.
- El informe semanal omite la recuperación si quien lo mira no tiene ese permiso.
- Strava queda fuera de los avisos del club, del calendario `.ics` y de las marcas que van a la IA. **Cambio visible:** el aviso de carga de la propia atleta ya no cuenta sesiones de Strava.
- El almacenamiento sin conexión del navegador ya no guarda páginas de salud o finanzas: solo `/offline` y las de la sesión del día.
- Recalcular desde una cuenta de entrenadora ya no cuenta sesiones de Strava, y la administración ya no deja su IP ni navegador en la Actividad de la persona afectada.

**Seguridad**
- **Login:** cuenta fallos por correo+IP y por correo. Tras 5 fallos (15 min) se cierra esa IP; tras 20 solo se cierra a dispositivos no reconocidos. Retraso progresivo (1–8 s) en navegadores nuevos tras 4 fallos.
- 2FA con límite de intentos al confirmar o desactivar. El registro por API exige aceptar las condiciones y responde igual exista o no el correo. Las peticiones que modifican datos comprueban el origen.
- En producción, la app **no arranca** con un secreto corto o de ejemplo, `http://` público o la contraseña de BD de ejemplo: revisa tu `.env` antes de actualizar.
- Los errores internos ya no muestran detalles al usuario.

**Experiencia**
- Esqueletos de carga en las páginas índice, páginas de error y 404 en español, aviso «Sin conexión» y aviso «Nueva versión, recargar».
- Diálogos de confirmación propios (accesibles, botones ≥ 44 px) en lugar de los del navegador; «Saltar al contenido»; estados vacíos en Inicio, finanzas, recuperación y prehab.
- **Formatos:** fechas como «20 oct 2026» en zona Europe/Madrid y cifras con coma decimal («7,8 h»).
- **Menú más corto:** la bienvenida de una cuenta nueva marca solo Entreno y Recuperación y ofrece el resto. Las cuentas actuales no cambian. Enlaces nuevos entre Planificación, Recuperación, «De un vistazo» y «Revisión».

**Rendimiento**
- Sesión memoizada por petición y panel del club en lote: con 20 atletas, de ~410 a 15 consultas.

**Operación**
- Registro JSON con lista blanca de campos y sin datos personales; errores 5xx por ruta anónima y aviso de copias antiguas (> 36 h) en «Estado»; `/api/health` incluye la cola de trabajos.
- La imagen Docker incluye Chromium (`CHROMIUM_PATH`) para el PDF del estudio.
- La CI ejecuta las 43 suites E2E (10 base y 33 en `e2e-extra`, que incluye las de v2.5).

**Datos**
- **Una migración aditiva** (`v2_5_features`): siete índices por usuario (`PlanFeedback`, `CalendarFeed`, `SharedReport`, `ReturnProtocol`, `HabitLog`, `PrehabLog`, `RoutineTest`) y las tablas nuevas `StudyModule` y `StudyTopic` con la columna `StudyDocument.moduleId`. No toca filas existentes.
- **Dependencia de ejecución nueva:** `playwright-core` (maquetación del PDF).
- **Aviso:** si actualizaste el servidor con `main` antes del 25/10/2026, la migración `v2_5_features` ya constaba como aplicada sin las tablas de Estudio y `/study` falla. Reparación en `docs/migracion-v2-4-a-v2-5.md` («Si Estudio falla…»).

## v2.4.0 — perfil fuerza-velocidad, sugerir fotogramas y auditoría (17/10/2026)

**B1 · Medición del TTFB a 390 px**
- Medido por ruta: ninguna pasa de ~95 ms de mediana en el contenedor. Es **solo medición, sin cambios de producto** (detalle en `docs/ttfb-v2-4.md`; las mejoras de rendimiento llegan en v2.5).

**B2 · Tablas y rejillas a 390 px**
- Revisadas con datos largos en claro y oscuro: sin recortes ni scroll horizontal, y una suite E2E las vigila.

**B3 · Roles del staff de un club**
- El cambio de rol queda en la Actividad de la persona afectada (rol anterior → nuevo y quién lo cambió).
- Una cuenta de atleta ya no se promueve a staff por PATCH (como al invitar).

**B4 · Reglas para combinadas**
- Decatlón y heptatlón reciben `fast-cap` y `jump-cap`, con tus umbrales de preferencias y sin datos de Strava.

**B5 · Perfil F-V**
- **Entreno → Tests → Perfil F-V:** con 2–4 cargas de salto SJ calcula F0, V0, potencia máxima, pendiente, perfil óptimo y desequilibrio. Exige un ajuste mínimo (r² ≥ 0,95). El óptimo sigue el modelo de Samozino y no se ha contrastado con la tabla del artículo.
- Entrada manual: no va a la IA ni a la entrenadora. Exportar y restaurar incluyen las series.

**B6 · Sugerir fotogramas** (en «Medir salto», **experimental y apagado por defecto**)
- Propone el despegue y el aterrizaje analizando el vídeo en tu navegador (el vídeo no sale de él). «Aceptar» solo rellena las marcas; nada se guarda sin «Añadir intento».
- **Los umbrales son estimaciones sin calibrar y no se ha comprobado con vídeos reales:** revisa siempre las marcas a mano.

**Datos**
- **Una migración aditiva** (`v2_4_features`): solo añade la tabla `FvSeries`. Sin variables nuevas.

**Pruebas**
- Nuevas suites E2E: v24a (TTFB), v24b (tablas a 390 px) y v24c (perfil F-V); `salto` ampliada para sugerir fotogramas.

## v2.3 — navegación y móvil a 390 px (16/10/2026)

**Navegación**
- **Barra inferior** de 5 huecos (Inicio, tres destinos que se rellenan si ocultas módulos y «Más») y menú agrupado: Entrenamiento y salud · Clubes y coach · Herramientas · Configuración. Se quitó la hamburguesa. El escritorio usa los mismos grupos en el lateral.
- «Mis atletas» (entrenadoras), Administración (solo ADMIN), Privacidad y Notificaciones ya salen en el menú.

**Pantallas reorganizadas**
- **Entrenamiento, Tests y Métricas:** accesos agrupados («Medir y analizar», «Planificar y biblioteca»), pestañas en Tests e índice de secciones en Rendimiento, con lo de tu prueba primero.
- **Clubes, entrenadoras y fisio:** accesos arriba, «Mis entrenadoras», cumplimiento en lista en móvil, formularios plegados y estado vacío en protocolos.
- **Ajustes:** siete grupos con índice (Perfil y entreno · Entrenadora · Avisos y app · Conexiones e IA · Cuenta y seguridad · Tus datos · Administración). Mismas opciones y mismos enlaces directos.

**Móvil**
- Auditoría de objetivos táctiles de 44 px en 55 pantallas a 390 px, en claro y oscuro: casillas, desplegables y enlaces corregidos. Sin desbordes laterales.
- Un `error.tsx` común para toda la app: si falla una carga tras actualizar, ofrece recargar.

**Datos**
- **Sin migración** y sin variables nuevas. Ningún cambio de privacidad: lo importado de Strava y la salud cifrada siguen fuera de la IA y de la entrenadora.

**Pruebas**
- Nuevas suites E2E: v23a, v23b, v23c y v23d (fallan si hay un control < 44 px o scroll horizontal).

## v2.2 — privacidad de Strava, vigilancia en base de datos, pista y móvil (16/10/2026)

**Privacidad e integridad**
- **Lo importado de Strava ya no llega a la entrenadora** en ninguna vista: lista y detalle de `/coach`, hilo de comentarios, marcas, informe compartido por enlace y planificar varias atletas. La carga (`pmc`) se oculta si hay Strava en la ventana. Un test transversal vigila que no vuelva a pasar.
- **Vigilancia y métricas del servidor en base de datos**: con varias réplicas ya no se repiten ni se pierden avisos y las métricas suman todas las réplicas.
- **Restaurar una cuenta** recupera también el perfil de atleta (prueba, disciplinas y constantes de carga).

**Pista**
- **PR de tiempo** por distancia en series escritas a mano (velocidad, vallas, fondo), temporadas con tiempos y «Mi prueba» también en la bienvenida.
- **Tres reglas nuevas** con umbrales en «Mis reglas»: volumen a alta velocidad, subida semanal de km y tope de saltos. Solo con datos propios (sin Strava).
- **Plan con IA** parte de tu prueba (solo la clave de la especialidad, nunca salud ni Strava).

**Móvil**
- Tablas con desplazamiento propio, rejillas de 2 columnas en pantallas estrechas y objetivos táctiles de 44 px; la tira semanal también. Barrido de 55 pantallas a 390 px en claro y oscuro sin desbordes.

**Otros**
- **Borrar ejercicios propios** (y su vídeo cifrado); con series registradas se rechaza para no perder el historial.
- **Aviso a la atleta** (push o Telegram, sin email) al compartirle un protocolo de fisio, con texto genérico.
- **Auditoría de club**: aceptar, salir, rechazar, cambiar ámbitos o ser expulsada quedan en tu Actividad.

**Datos**
- Una migración aditiva (`v2_2_features`): tablas `WatchAlert` y `ApiMetricMinute`. Probada sobre una copia con datos sintéticos: los recuentos y la huella de las sesiones no cambian.

**Pruebas**
- Nuevas suites E2E: v22a y v22b. Pendiente a mano de la usuaria: probar el medidor de salto con vídeo HEVC/.mov real en un iPhone.

## v2.1 — más disciplinas, ejercicios con vídeo propio, curvas de referencia y protocolos de fisio (15/10/2026)

**Disciplinas**
- **Mi prueba** (Ajustes): elige tu especialidad (100 m … decatlón). `/training/new` abre en **Pista** (velocidad, vallas, fondo, combinadas) o **Técnica** (saltos). Series con m/s en velocidad y ritmo en fondo; el resumen muestra tu mejor tiempo.
- Lanzamientos, tonelaje y TSS no cambian.

**Biblioteca de ejercicios con vídeo propio** (`/training/exercises`)
- Añade descripción y un vídeo **MP4 o WebM** (hasta 25 MiB) a tus ejercicios. Se guarda cifrado y solo lo ves tú (y tu entrenadora, con el ámbito de sesiones). Los ejercicios del catálogo no llevan vídeo.
- **QuickTime (.mov) y MKV se rechazan**: si el iPhone graba .mov, expórtalo a MP4.

**Medidor de salto**
- Fps de captura **PAL** (25, 50, 100) además de 30, 60, 120 y 240. Acepta el **.mov del iPhone**; si el navegador no puede decodificarlo (HEVC en un ordenador) lo explica en vez de bloquearse. Deslizador de fotograma y avance ±1 más fluido. El vídeo sigue sin salir del navegador.
- **Cálculo corregido con vídeos convertidos y cámara lenta parcial**: la altura se calcula con los fps **del fichero** que recibe el navegador, y solo con los de grabación dentro del tramo de cámara lenta (nuevo selector «¿Se ve a cámara lenta?»). Avisa si el móvil convirtió el vídeo al elegirlo (p. ej. 100 → 25 fps) o si el tramo marcado no está ralentizado. Nueva guía para grabar y subir el vídeo con la mayor precisión.

**Entrenadora y atleta**
- **Curvas de referencia citadas** (`/training/tests/curvas` y `/comparar`): compara un test con una curva con estudio, autores, año y cita obligatorios. El catálogo empieza **vacío**: se dan de alta a mano. Sin fecha de nacimiento no se compara. Nada va a la IA.
- **Protocolos de fisio compartidos** (`/recovery/fisio`): la entrenadora crea fases con ejercicios y criterios y los comparte con una atleta vinculada (ámbito de recuperación). La atleta lo ve en solo lectura y marca criterios y dolor del día. Quitar el acceso borra su seguimiento.

**Datos**
- Una migración aditiva (`v2_1_features`): `AthleteProfile.primaryEvent`, cinco columnas nuevas en `Exercise` y tablas `ReferenceCurve`, `PhysioProtocol` y `PhysioProtocolShare`. Probada sobre una copia de la v2.0.
- **Exportar tu cuenta** incluye descripción de ejercicios, tus curvas y protocolos y lo recibido. **Restaurar** (cuenta vacía) recupera la descripción, no los vídeos ni los vínculos compartidos, y las exportaciones de la v2.0 se siguen restaurando.
- **Corrección:** al restaurar, las sesiones de pista conservan ahora su disciplina.

**Pruebas**
- Nuevas suites E2E: v21a, v21b y v21c.

## v2.0 — clubes, planificar varias atletas, flashcards compartidas, VFC y tendencias, varias réplicas (14/10/2026)

**Clubes y cuotas internas**
- **Clubes** (`/clubs`): una administradora crea el club e invita a entrenadoras y atletas. Pertenecer a un club **no da acceso** a tus datos: tú aceptas y eliges qué ámbitos ve y si puede planificar.
- **Cuotas:** solo la administradora del club las apunta y marca como pagadas; tú ves las tuyas. Sin pasarela de pago ni email.

**Entrenadora**
- **Planificar varias atletas** (`/coach/multi`): copia una semana tipo o un plan propio a varias atletas a la vez. Cada una recibe un **borrador** que activa ella.
- **«Qué pasa si»:** simula sin escribir nada la carga prevista con la copia, con afinamiento o recolocando choques.

**Estudio**
- **Flashcards compartidas:** comparte un mazo por email. Cada persona repasa con **su propio progreso** (SM-2); quien lo recibe no puede editarlo ni borrarlo. Quitar el acceso borra su progreso en ese mazo.

**Recuperación**
- **Semanas de VFC del PDF:** se marcan las semanas «VFC» del plan y el calendario las etiqueta. El aviso de caída de VFC solo salta en esas semanas (con al menos 3 mañanas de datos).
- **Tendencias** (`/recovery/trends`): sueño, VFC, carga y días con molestia por meses, con aviso si el último mes se aleja de los anteriores. Umbrales editables en Mis reglas.

**Salto**
- **Medidor de salto por vídeo** (`/training/tests/salto`): CMJ, SJ, Abalakov y DJ por tiempo de vuelo. El vídeo no sale de tu navegador.

**Varias réplicas**
- Las tareas programadas y el sondeo de Telegram llevan un cerrojo en la base de datos: puedes ejecutar más de una réplica sin duplicar avisos.
- El límite de peticiones pasa a la base de datos, con claves cifradas (ya no hay IPs en claro). Al actualizar, los contadores vigentes se reinician.

**Datos**
- Una migración aditiva (`v2_0_features`): clubes, cuotas y progreso de flashcards por persona. El estado de repaso de tus tarjetas se copia solo a la tabla nueva. Probada sobre una copia de la v1.10.
- **Exportar tu cuenta** incluye ahora tu progreso de flashcards y tus clubes y cuotas. Restaurar sigue siendo en una cuenta vacía; los clubes y mazos compartidos no se restauran (son vínculos).

**Pruebas**
- Nuevas suites E2E: salto, v20a–v20e.

## v1.10 — datos e integraciones: Telegram, alimentos españoles, OCR, calendarios, IA en nutrición y Strava (10/10/2026)

**Telegram por usuario**
- **Vincular:** Ajustes → Notificaciones: código de un solo uso que envías al bot (`/start CÓDIGO`); `/stop` lo desvincula.
- **Avisos:** te llegan los mismos que en el móvil y respetan tus horas de silencio. Los de salud llegan sin detalles.
- **«Entreno sola»** avisa a tu contacto también por Telegram.
- **Administración:** el enlace de contraseña nueva se puede enviar por Telegram.
- **Seguridad:** el bot se consulta desde el servidor; no se abre nada hacia fuera.

**Alimentos**
- **Catálogo local de marcas españolas** (Hacendado, Carrefour, Dia, Eroski, Alcampo, Consum, Milbona, Chef Select y Aldi) desde Open Food Facts:
  - se actualiza solo cada semana, sin pasar de su límite de 10 búsquedas por minuto;
  - buscar un alimento ya no depende de la red.
- **Mis alimentos:** los tuyos, por 100 g, que solo ves tú. Puedes leer la tabla de la etiqueta con la cámara.
- **Micronutrientes:** hierro, calcio, vitamina D, B12, magnesio, sodio y potasio.
  - Media de 7 días frente a tus objetivos (referencia general de la EFSA, editable).
  - Avisa si pocos alimentos traen el dato.
- **BEDCA no se incluye:** su licencia no lo permite sin autorización expresa.

**OCR en tu servidor (Tesseract)**
- Apuntes escaneados (PDF sin texto).
- «Rellenar desde un ticket» en los movimientos.
- «Leer la etiqueta» en tus alimentos.
- Todo se revisa antes de guardar y nada sale del servidor.

**Calendarios y suplementos**
- **Horario de la universidad:** importar su `.ics` (clases semanales y exámenes) con vista previa.
- **Calendario de la federación o del club:** también en Excel (.xlsx) y PDF. Sin *scraping*.
- **Suplementos:** aviso con enlaces a la Lista de Prohibiciones de la AMA y a la CELAD.

**IA en nutrición (con tu IA y tu permiso)**
- **Foto de la comida:** propone alimentos y gramos del catálogo; la foto no se guarda.
- **Proponer la semana:** con tus recetas, según tus objetivos; aceptas los días que quieras.
- **Proveedores:** la capa de IA acepta imágenes en Gemini, OpenAI y compatibles, y Anthropic.

**Strava**
- **Conectar:** Ajustes → Strava. Se importan tus actividades como sesiones: los últimos 30 días y después cada hora.
- **Sus condiciones:** lo importado no va a la IA y no lo ve tu entrenador/a.
- **Desconectar:** revoca el permiso y, si quieres, borra lo importado.

**Pruebas**
- Anonimizador de actividades reales (`scripts/anonymize-activity.mts`) para usarlas en los tests sin datos personales.
- Nueva suite E2E v110.

## v1.9 — Atlenza: uso solo con permiso, IA propia de cada usuario y vigilancia interna (10/10/2026)

**Licencia y autoría**
- **Atlenza**, de David Ornelas Luna. **Todos los derechos reservados:** el código se puede ver en GitHub, pero usarlo, instalarlo, copiarlo o modificarlo requiere permiso escrito, que se pide abriendo una issue (`LICENSE`, `NOTICE`).
- **`THIRD_PARTY_NOTICES.md`** generado desde las dependencias. La CI rechaza las licencias propietarias o de *copyleft* fuerte en producción.
- **Página «Acerca de»** con autoría, licencia y atribuciones (Open Food Facts, Open-Meteo, Geist y Lucide).
- **Sin componentes con licencia propietaria:** el lector de ficheros FIT pasa del SDK de Garmin a `fit-file-parser` (MIT).
- Las escalas de brazo y hombro, y de Aquiles, se presentan como **propias y no validadas**.
- **Aviso fijo** en Recuperación: información orientativa; no es un producto sanitario.

**Acceso solo con permiso**
- **Registro por invitación** de un solo uso, con caducidad, desde el panel o con `npm run user -- invite`.
- **Condiciones de uso** versionadas: se aceptan al registrarse, o en una pantalla al entrar quien aún no lo haya hecho.
- **Panel de administración** (`/admin`, con 2FA o llave):
  - invitar y revocar invitaciones;
  - suspender y reactivar cuentas (la suspensión cierra sus sesiones);
  - **enlace de contraseña nueva** de un solo uso (1 h), sin email.

**IA propia de cada usuario**
- En **Ajustes → IA** cada persona elige su proveedor, se prueba la conexión antes de guardar y la clave va cifrada (solo se ven sus 4 últimos caracteres):
  - Google Gemini;
  - cualquier API compatible con OpenAI (OpenAI, Mistral, Groq, DeepSeek, OpenRouter, Together);
  - un modelo local autorizado por la administración (Ollama, LM Studio, vLLM);
  - Anthropic.
- **Cambiar de proveedor** vuelve a pedir el permiso de IA y reindexa los apuntes. Sin embeddings (Anthropic), los apuntes se buscan por texto.
- La clave del servidor `GEMINI_API_KEY` pasa a ser solo un **respaldo opcional**.
- Protección contra peticiones a la red interna: las URL de los usuarios deben ser https y públicas.

**Calidad y operación**
- **Editar una sesión** ya no pierde el RIR, el tempo, el descanso, el fallo, las notas, la velocidad ni los kg sugeridos de cada serie.
- **Ejercicios globales únicos:** índice parcial; la migración fusiona duplicados si los hubiera.
- **Vigilancia interna:** cada 5 min comprueba la BD, las migraciones, las copias, la cola, el disco y los picos de errores, y avisa por **Telegram** (opcional) de cada problema y de cuando se resuelve. `scripts/watchdog.sh` (cron del servidor) avisa si la web entera cae.
- **Métricas internas** en `/admin`: peticiones, errores y latencias de la API en la última hora, memoria, BD y cola. Sin servicios externos.
- **OWASP ZAP** (auditoría pasiva) en la CI.
- La imagen *migrate* incluye todo lo que necesita `npm run user`; un test lo comprueba.
- Manual del backend al día: IA por proveedor y limitaciones resueltas y nuevas.

## v1.8 — calidad, experiencia de uso y 12 funcionalidades nuevas (10/10/2026)

**Regla de diseño de siempre:** nada toca tu planificación sin confirmar y la salud no sale de tu cuenta. Lo nuevo de esta versión no lee salud cifrada (el informe de temporada, «Mi semana» y los CSV tampoco).

**Calidad, seguridad y operación**
- **Accesibilidad WCAG 2.1 AA:** axe revisa las páginas principales en la CI (0 fallos serios). Sube el contraste del texto secundario y de los avisos emergentes.
- **Menos JavaScript:** las gráficas cargan en diferido. La página más pesada baja de ~435 a ~330 KB (gzip) y la CI falla si alguna pasa de 380 KB.
- **Uso local** (Ajustes → Lo que más y menos usas): contador semanal de páginas, solo en tu servidor y desactivable.
- **Ocultar módulos** (Ajustes → Módulos): desaparecen del menú y del panel sin borrar nada.
- **Estado del servidor:**
  - versión del código y aviso de **versión nueva disponible** en GitHub;
  - **errores recientes** del servidor e informes de la CSP (sin datos personales, 30 días);
  - **revisión de integridad**: ficheros sin registro, sesiones sin TSS y carga desfasada.
- **Aviso a la administración** si la última copia de seguridad falló o tiene más de 36 h. Sustituye a la «prueba de restauración mensual» del plan: `backup.sh` ya restaura y comprueba **cada** copia.
- **El límite de intentos** de login, llave, registro y contraseña vive en la base de datos: sobrevive a los reinicios.
- **La administración exige 2FA o una llave de acceso** además del rol ADMIN.
- Módulos `v17-*` renombrados por dominio (sin cambios de lógica).

**Experiencia de uso**
- **Primer uso guiado** (`/welcome`, 3 pasos): qué módulos usas, tu perfil y horas de silencio. El panel te lo ofrece mientras no lo hagas.
- **Centro de notificaciones** con campana y no leídas. Todo aviso queda ahí aunque no tengas el push activado.
- **Horas de silencio:** sin push en esa franja, salvo seguridad y «entreno sola».
- **Papelera de 7 días** para sesiones, comidas y movimientos: «Deshacer» en el aviso y Ajustes → Papelera.
- **Compartir con LifeOS** desde otras apps (con la app instalada; Android/Chrome). Según el fichero:
  - `.ics` o CSV → importar competiciones;
  - PDF o zip → importar el plan;
  - extracto → finanzas;
  - apuntes → estudio;
  - foto → molestia o justificante.
- **Búsqueda** ampliada: etiquetas del diario técnico, competiciones, rutinas, trabajos y recetas.
- **Tamaño de letra y contraste alto** (Ajustes → Accesibilidad).

**Funcionalidades nuevas**
- **Revisión semanal** (domingo, con aviso desactivable): resumen y tres preguntas. El foco elegido sale en el panel toda la semana.
- **Objetivos** con progreso automático (mejor marca, último test, racha de un hábito o gasto del mes) o a mano.
- **Informe de temporada** imprimible: marcas, carga por mes, competiciones, molestias y balance deportivo.
- **Viaje de competición:** lugar del estadio y pronóstico del día (Open-Meteo, 16 días antes) con consejos para la bolsa.
- **Examen simulado** con tus flashcards: tiempo, autoevaluación y las falladas vuelven al repaso.
- **Reglas de categoría aprendidas:** «aplicar a los parecidos» categoriza ya los movimientos iguales y los de las próximas importaciones.
- **Fondo de emergencia:** meses de gastos cubiertos, objetivo configurable y proyección a 12 meses.
- **Biblioteca de la entrenadora:** comparte plantillas y el atleta las copia (con sus ejercicios).
- **CSV** de recuperación, comidas y estudio (además de entrenos y finanzas).
- **Comparar una rutina con una cuenta demo** (solo administración).
- **«Recordar en 1 h»** en las notificaciones.
- **Mi semana:** entreno, clases, exámenes, estudio, entregas, citas y competiciones en una vista.

**Datos**
- Migración aditiva `v1_8_features`, probada sobre una copia v1.7 con datos (idénticos antes y después).
- Exportación con revisiones, objetivos, reglas, bandeja, uso y papelera. Se restauran revisiones y objetivos; los de gasto no, porque las finanzas no se restauran.

## v1.7 — seguridad, privacidad (RGPD/LOPDGDD), menos recursos y 30 funcionalidades (10/10/2026)

**Regla de diseño de toda la versión: nada toca tu planificación sin que lo confirmes, y la salud no sale de tu cuenta.** Las rutinas del cuestionario quedan como **borrador**. Todo lo de salud nuevo (bienestar, escalas, fotos, anticoncepción, menopausia) va **cifrado**: nunca va a la IA, la entrenadora no lo ve y no sale en el `.ics` ni en los informes compartidos (solo en los que tú creas para tu médica o fisio). Entra en la exportación y en el borrado.

**Operación y menos recursos**
- `update.sh` construye la imagen nueva **antes** de parar nada (si el build falla, no cambia nada).
- `update.sh` borra los contenedores `web` huérfanos que causaron el «Conflict» de la v1.6 y reintenta una vez.
- `update.sh` aplica la configuración nueva de la base de datos y actualiza el servicio de copias si está en marcha.
- **Límites de memoria y CPU** configurables:
  - `web`: 1 GB y heap de Node de 640 MB;
  - `db`: 768 MB;
  - `backup`: 256 MB.
- Postgres ajustado para un servidor pequeño: `shared_buffers` 128 MB, `max_connections` 30, autovacuum cada 5 min y registro de consultas lentas.
- La app abre como mucho 5 conexiones a la base de datos (`DB_POOL_MAX`).
- **Contenedor web endurecido:**
  - sistema de ficheros de solo lectura (con `/tmp` y la caché de Next en memoria);
  - sin capacidades (`cap_drop: ALL`) y `no-new-privileges`;
  - imagen sin npm ni yarn.
- La imagen pesa menos: no lleva el código fuente.
- Imágenes fijadas por versión: Postgres + pgvector 0.8.7 y pgAdmin 9.18.
- Cabeceras de seguridad nuevas: CORP, Origin-Agent-Cluster, X-Permitted-Cross-Domain-Policies y sin `X-Powered-By`.

**Seguridad**
- **Llaves de acceso (passkeys):** entra con la huella o la cara del móvil (Ajustes → Llaves de acceso). Requieren HTTPS y `AUTH_URL` con tu dominio.
- **Contraseñas con Argon2id.** Las antiguas (scrypt) se convierten solas la próxima vez que entres.
- **Registro de actividad encadenado:** cada evento lleva la huella del anterior. Si alguien lo toca en la base de datos, Ajustes lo dice.
- **Avisos push** de eventos sensibles: cuenta bloqueada, contraseña, email o 2FA cambiados, llave añadida o quitada, datos descargados, enlace compartido creado y sesiones cerradas.
- **Rotación de claves de cifrado** sin perder datos:
  - variables `*_PREVIOUS`;
  - botón «Volver a cifrar» en Estado del servidor.
- **Copias de seguridad:**
  - mensuales que se guardan `BACKUP_KEEP_MONTHS` meses;
  - copia opcional a otra máquina por SSH (`BACKUP_REMOTE`).
- **CI:**
  - Trivy analiza la imagen (falla con vulnerabilidades altas o críticas que tengan arreglo);
  - lista de componentes (SBOM CycloneDX).
- **Plan de respuesta a incidentes** con plantilla de notificación a la AEPD en 72 h: `docs/seguridad-incidentes.md`.

**Privacidad (RGPD y LOPDGDD)**
- **Consentimientos con versión e historial** (IA, salud, entrenadora y contacto de seguridad). El de IA explica la transferencia internacional (Google).
- **Mis derechos** (Ajustes → Privacidad):
  - acceso y portabilidad (exportación);
  - rectificación;
  - supresión;
  - oposición;
  - **limitación del tratamiento**: corta la IA, el acceso de la entrenadora y los enlaces compartidos hasta que la levantes.
- Cada solicitud queda registrada.
- **Plazos de conservación** con borrado automático: registro de actividad, «entreno sola», notificaciones, enlaces caducados y cuentas demo. Se cambian con `RETENTION_*_DAYS`.
- **Páginas públicas** `/legal/privacidad` y `/legal/aviso`, rellenas con tus datos desde variables (`LEGAL_*`). Solo cookies técnicas.
- **Plantillas** en `docs/rgpd/`: registro de actividades, EIPD y contrato de encargado. Solo hacen falta si otras personas usan tu servidor.

**1 · Creador de rutinas con cuestionario** (Entreno → Crear mi rutina)
- **El cuestionario** recoge quién eres, tu salud (estilo PAR-Q), tests sencillos, objetivos a corto y largo plazo y tu horario.
- **El perfil** sale con su porqué.
- **La rutina se genera sin IA y queda en borrador**, para revisarla y activarla.
- **Bloqueos de prudencia:**
  - si marcas algo en salud, pide antes el visto bueno de un profesional;
  - con embarazo o posparto no se genera.
- **Gráfica de progreso proyectado** por test:
  - línea esperada y franja prudente–optimista;
  - tus retests encima.
- La gráfica es una **estimación** con rendimientos decrecientes, no una promesa.

**Entreno y competición (2–8)**
- Diario técnico con etiquetas y búsqueda.
- Importar calendario de competiciones desde `.ics` o CSV, sin duplicar.
- Simulador de los 6 intentos (a qué hora te toca cada uno).
- Calentamientos de pruebas combinadas según el hueco entre pruebas.
- Lanzamientos por implemento y semana.
- Comparador de dos sesiones.
- Récords por temporada y categoría RFEA.

**Salud (9–17)**
- Diario de sueño: horas, latencia, despertares, cafeína que queda al acostarte e higiene, con consejos.
- **Escalas:** EVA, QuickDASH y una adaptación del VISA-A para el Aquiles. Sirven para ver la tendencia, no para diagnosticar.
- Movilidad sugerida según la fatiga por zona de tu última sesión.
- **Fotos de lesión:**
  - el navegador las reescala y les quita el EXIF;
  - se guardan cifradas en disco y no se cachean;
  - se borran con la molestia.
- Respiración guiada: caja, 4-7-8, coherencia y activación.
- **Ánimo y estrés** con tendencia. Si el ánimo sigue bajo, recomienda hablarlo y da la línea 024.
- **Anticoncepción:** cómo cambia la lectura del ciclo.
- **Peri y posmenopausia:** pautas y registro de síntomas.
- **Informe anual de salud:** enlace temporal con 12 meses mes a mes.

**Nutrición y estudio (18–24)**
- **Plan semanal de comidas** con tus recetas. Los ingredientes pasan a la lista de la compra escalados a las raciones.
- **Escáner en el súper:** tacha lo que escaneas o lo añade, con el Nutri-Score.
- **Calendario de suplementos sin dosis:**
  - qué días toca y si lo tomaste;
  - cumplimiento de la semana.
- **Tasa de sudoración:** cuánto pierdes por hora y cuánto beber para no pasar del 2 %.
- **Tarjetas de repaso a mano** (sin IA, mismo SM-2). Se pueden pegar varias como «pregunta | respuesta».
- **Trabajos y entregas** con avisos y nota media ponderada.
- **Concentración por franja horaria:** cuándo te rinden más los pomodoros.

**Finanzas y plataforma (25–30)**
- **Presupuesto de la temporada** por conceptos, con previsión. Toma la mayor de dos:
  - el ritmo actual;
  - el calendario: competiciones que quedan × coste medio.
- **Justificantes** (PDF o foto) en cada gasto:
  - se comprueba la firma real del fichero;
  - se guardan cifrados;
  - entran en la rotación de claves.
- **Subidas de precio de suscripciones:**
  - se detectan en los cargos o al cambiar el importe;
  - aviso en Finanzas y en el resumen diario.
- **Sin conexión:** agua, hábitos y comidas también pasan por la bandeja. Los hábitos no se invierten si se reenvían.
- **«De un vistazo»** (`/glance`): el día en una lista ligera, sin gráficas.
- **Cuentas de demostración por tipo de público** (solo administración): principiante, corredora, persona mayor, posparto y lanzador.
  - datos inventados y correo `.invalid` que no existe;
  - contraseña mostrada una vez;
  - **se borran solas a los 30 días**.

**Exportar y restaurar:**
- **La exportación incluye todo lo nuevo:**
  - llaves (solo el nombre);
  - consentimientos;
  - rutinas;
  - bienestar descifrado;
  - metadatos de fotos y justificantes;
  - plan de comidas;
  - tomas;
  - sudoración;
  - trabajos;
  - presupuesto;
  - cambios de precio.
- **La restauración recupera:**
  - etiquetas;
  - tomas;
  - plan de comidas;
  - sudoración;
  - trabajos;
  - presupuesto;
  - bienestar (cifrado otra vez con la clave del servidor).

**Lo que no se ha hecho y por qué:**
- **Análisis de vídeo:** lo descartaste.
- **Caché del panel en memoria:** con una sola persona, el riesgo de ver datos viejos pesa más que el ahorro.
- **ENS y NIS2:** no te obligan. Se han usado como buenas prácticas, sin afirmar que se cumplen.

## v1.6 — 36 funcionalidades: mujeres, fuerza autorregulada, plan inteligente, jabalina, salud, cocina, estudio y viajes (9/10/2026)

**Regla de diseño de toda la versión: nada toca tu planificación sin que lo confirmes.** Los kg del día, el afinamiento y la recolocación son **sugerencias** junto al plan; solo se aplican con «Usar» o «Aplicar». El afinamiento se guarda aparte (`PlanDay.taperPct`), se aplica al mostrar el día y se quita con un botón: el contenido del día queda intacto (lo comprueba un test de integración).

**Mujeres** (todo cifrado, nunca a la IA, la entrenadora no lo ve, fuera del `.ics` y de los informes compartidos; entra en la exportación y en el borrado)
- **Patrón ciclo–rendimiento:** con ≥ 3 ciclos registrados compara RPE, kg frente a la RM, marcas y readiness en días con y sin síntomas. Con pocos datos dice «aún no hay suficiente».
- **Predicción aprendida:** probabilidad de síntomas por día del ciclo calculada con tus registros; sustituye a la previsión genérica cuando hay datos (calendario y versión suave).
- **Salud ósea:** cribado (fracturas de estrés previas, regla ausente, disponibilidad energética, impactos semanales, calcio y vitamina D) con aviso de prudencia y recordatorio opcional de trabajo de impacto.
- **Informe para tu médica:** enlace temporal (7 días, revocable) con ciclo, analíticas y cribados; HTML sin JavaScript, descifrado solo al servirlo.
- **Hierro en la dieta:** marca «Fe» en comidas y favoritas (y el hierro de OpenFoodFacts si viene), días ricos en hierro por semana y consejos (vitamina C, café y té). Nunca da dosis.
- **Entreno sola, con aviso:** «Salgo» con hora de vuelta y «Llegué». Si no llegas a tiempo, tu contacto de confianza (otra cuenta de LifeOS que aceptó el vínculo) recibe un push. Ubicación solo si la compartes en ese momento. **Sin SMS ni email:** el contacto necesita la app con notificaciones.

**Fuerza y prevención**
- **Kg del día autorregulados:** con el RIR (o la velocidad) de la primera serie efectiva estima tu RM de hoy y sugiere el kg, como mucho ±5 % del plan (editable en Mis reglas) y redondeado a tus discos. «Usar en las series que quedan» lo aplica al formulario; el plan y la tabla de RM no cambian. «Planificado frente a hecho» enseña plan / sugerido / hecho.
- **Prehabilitación** de hombro y codo: rutinas editables, marcado de un toque y adherencia semanal.
- **Fatiga por zona** (0–10) al cerrar la sesión, con tendencia en Recuperación; una zona alta entra en el semáforo.
- **Antropometría:** perímetros y pliegues con tendencia (solo tú).

**Planificación inteligente**
- **Afinamiento** antes de una competición A: recorta un % de series los N días previos (Mis reglas). Reversible.
- **Recolocar una sesión saltada:** huecos que respetan las horas entre lanzamientos, los exámenes y los días previstos con síntomas. Solo mueve al pulsar.
- **Semáforo del día** en Inicio (normal / suave / descanso) con el porqué: readiness, Hooper, molestias, vuelta tras lesión, fatiga por zona y ciclo (si lo usas).
- **Semanas tipo:** guarda una semana de tu plan propio y aplícala a otra (nunca a planes importados ni con IA).
- **Comparar temporadas:** carga, lanzamientos, marcas y días con molestias, año frente a año.

**Jabalina y competición** (Entreno → Jabalina)
- **Clave técnica** por sesión y su relación con la media y la mejor marca.
- **Equivalencia entre implementos** (regresión con tus datos) y progresión por peso.
- **Condiciones y marcas:** ¿día bueno o progreso? (residuo frente a la tendencia).
- **Mínimas** con fecha límite, lo que falta y la tendencia.
- **Previsión de marca en competición** con margen de error, a partir de tu relación entreno/competición. Sin datos suficientes no la da.

**Recuperación y salud**
- **Importar Apple Health** (`export.xml`, leído en el navegador en streaming): sueño y FC en reposo. La VFC de Apple (SDNN) no se importa: no es comparable con la RMSSD.
- **Mapa corporal del dolor** táctil para molestias y sensaciones.
- **Suplementos** con marca, lote y dosis anotada, y recordatorio de comprobarlo en la lista oficial antes de competir. La app **no dice si algo está permitido**.
- **Citas** de fisio y médico con aviso la tarde anterior y **enlace para el fisio** (molestias, vuelta y carga; mismo patrón que el de tu médica).

**Nutrición**
- **Comida del día de competición** (antes / entre rondas / después) en el modo competición, con lo que toca ahora resaltado; plantilla editable.
- **Lista de la compra** a mano o desde tus favoritas (las que vienen de una receta aportan sus ingredientes).
- **Recetas** con macros por ración calculados por ingredientes (con búsqueda en OpenFoodFacts); se anotan en el día o pasan a favoritas.

**Estudio**
- **Plan hasta el examen:** reparte las horas que pidas por examen entre los días que quedan, descontando clases y días de entreno; la víspera, solo esa asignatura. Si no da tiempo, lo dice. El pomodoro tacha los bloques solo.
- **Notas y créditos** con media ponderada.
- **Clases y exámenes en el `.ics`** (opcional en Ajustes → Calendario; solo la asignatura, sin aula).

**Finanzas**
- **Viajes de competición:** presupuesto por partidas, gastos enlazados (quedan como deportivos y con su competición), lo que te cuesta tras el reembolso y lo que te debe la federación.
- **Plazos** (inscripciones, licencia, becas) con push N días antes.

**Plataforma**
- **Registrar sin conexión:** si guardas una sesión sin cobertura queda en una bandeja del móvil y se envía sola al volver; no se duplica aunque se reenvíe. Solo sesiones (agua y hábitos todavía no).
- **Restaurar una exportación** en una cuenta vacía (Ajustes). No entran finanzas, viajes, apuntes, planes importados ni vínculos.
- **Panel de entrenadora multiatleta:** comparativa de carga, cumplimiento y marcas, y comentar varias sesiones a la vez, con los mismos permisos (nunca salud ni finanzas).
- **Accesos directos** de la app instalada: Sesión, Agua, Pomodoro y Hábitos.

**Corrección:** el `.ics` escapa bien el punto y coma (RFC 5545).

**Base de datos:** una migración aditiva (`v1_6_features`): tablas nuevas y columnas opcionales. Probada sobre una copia de una BD v1.5 con datos: plan y sesiones idénticos byte a byte y sin diferencias de esquema después. Sin variables de entorno nuevas.

## v1.5 — Salud de la mujer, carga y recuperación, plan propio, estudio y plataforma (9/10/2026)

**Salud de la mujer** (Recuperación → Salud de la mujer; perfil de mujer u opcional). Todo **cifrado**, **nunca se envía a la IA**, la entrenadora **no lo ve** (ni con permiso de recuperación) y no sale en el `.ics` ni en el informe. Son herramientas de **cribado y prudencia, no diagnósticos**: cada aviso remite a una valoración profesional.
- **Disponibilidad energética** de 7 días ((kcal ingeridas − kcal del ejercicio) / kg de masa libre de grasa) con aviso por debajo de un umbral editable (30 por defecto). Si faltan datos de comida, lo dice en vez de estimar.
- **Cribado de RED-S** cada 3 meses: 8 preguntas orientativas inspiradas en los dominios del LEAF-Q (no es el cuestionario validado).
- **Regla ausente o irregular** a partir de «Mi ciclo» (> 90 días sin regla, ciclos > 35 días seguidos), sin anticonceptivo hormonal.
- **Analíticas:** ferritina, hemoglobina, vitamina D y otros; tendencia, aviso de ferritina baja (umbral editable) y recordatorio cada N meses. Nunca recomienda dosis.
- **Suelo pélvico:** síntomas con un toque, propuesta de reducir impactos y rutina de activación.
- **Embarazo y posparto:** modo manual que bloquea el plan con IA y oculta los avisos de rendimiento que no aplican; **vuelta posparto por fases** con criterios (Goom 2019) y el alta médica como requisito.
- **El ciclo en el plan:** días previstos de regla o síntomas en el calendario (solo para ti) y sugerencia de mover un test o una competición que cae en esos días. Semana de descanso de la píldora.
- Recordatorio push discreto (opcional) para registrar la regla.

**Técnica, carga y recuperación**
- **Consistencia técnica** por sesión (media, mejor, coeficiente de variación, % de nulos) y dispersión de intentos.
- **Condiciones automáticas** (temperatura, viento, lluvia) de Open-Meteo según **Ajustes → Mi pista**; sin red no pasa nada.
- **Calentamiento de competición cronometrado** hacia atrás hasta la hora de la prueba, con vibración.
- **Monotonía y strain de Foster** con aviso, **índice Hooper**, **deuda de sueño** y **hidratación** con objetivo que sube con calor y sesión.
- **Importar VFC y sueño desde CSV** (HRV4Training, Elite HRV, Garmin…) con el mapeo de columnas guardado.
- **Vuelta tras lesión por fases** con criterios de paso; mientras dura, calla los avisos de carga que no tocan.

**Planificación y entreno**
- **Plan propio** sin PDF ni IA: crear, editar días con su tabla, duplicar semana y activar.
- **Mover o duplicar** sesiones planificadas (respeta el día del plan y avisa de las 48 h entre lanzamientos).
- **Tests físicos** (30 m, saltos, balón medicinal… y los tuyos) con historial y gráfica.
- **VBT manual:** velocidad por serie, perfil carga-velocidad con RM estimada y aviso de pérdida de velocidad.
- **Planificado frente a hecho** por ejercicio y tonelaje semanal; **plan del día imprimible**.

**Astras AI** (con consentimiento de IA)
- **Pregunta a tus datos de entreno:** responde con un resumen numérico calculado en el servidor; sin datos de salud.
- **Dictar la sesión:** el navegador transcribe (el audio no sale del móvil) y el texto se convierte en el formulario para revisar.

**Estudio**
- **Horario de clases y exámenes** con aviso si un entreno cae el día de un examen o la víspera; los exámenes salen en el calendario.
- **Pomodoro** que anota las horas por asignatura, con gráfica semanal.
- **Hábitos diarios** con rachas, marcados de un toque en Inicio.

**Finanzas, entrenadora y plataforma**
- **Becas y saldo de la temporada:** los ingresos deportivos (becas, premios, patrocinios) frente a los gastos, con previsión a fin de año.
- **Material:** jabalinas (cuentan solas los lanzamientos con su peso), clavos y zapatillas con vida útil y **aviso de reposición**; se enlaza con el gasto de compra.
- **Comentarios de la entrenadora** en las sesiones (con permiso de sesiones), push al atleta y respuesta. Nueva vista **Mis atletas** (`/coach`).
- **Estado del servidor** en Ajustes (solo admin): versión, BD, migraciones, cola, planificador, espacio de subidas y **última copia** (el servicio `backup` la registra en la BD).

**Arreglos**
- **Guardar parte de «Mis reglas», una tarea o una molestia podía devolver otros campos a su valor por defecto** (zod 4 aplica los `.default()` también en `.partial()`). Afectaba a la v1.4 instalada; ahora solo se guarda lo que se envía.
- Elegir una plantilla en «Nueva sesión» vuelve a cargar el formulario.

**Migraciones:** `v1_5_features` y `v1_5_backup_log`, **solo aditivas** (tablas nuevas y columnas opcionales). Probadas sobre una copia de una BD v1.4 con datos. **Sin variables obligatorias nuevas.**

## v1.4 — Crear plan con IA y cerrar el ciclo plan → entreno → control (7/10/2026)

**Astras AI: «Crear mi planificación»**
- Cuestionario guiado **sin escribir nada** (chips, desplegables y fecha): objetivo, disciplina, nivel, días y minutos, dónde entrenas (por día) y con qué material, molestias, ejercicios que evitar, intensidad y estilo.
- **Seguridad previa (estilo PAR-Q):** si marcas dolor en el pecho, mareos, una cardiopatía, embarazo o una cirugía reciente, no se genera el plan y se recomienda una valoración médica.
- Gemini devuelve semanas tipo por fase; la app las convierte en días con fecha, las **valida** (material del sitio, zonas excluidas, minutos, progresión ≤ 10 %, calentamiento y descarga) y reintenta una vez si algo falla.
- **Borrador → vista previa → «Activar en mis entrenamientos»**, con aviso si se solapa con el plan importado. Regenerar o borrar.
- **Ajustes sin escribir:** versión suave del día, «hoy entreno en otro sitio» (cambia los ejercicios por otros compatibles) y «cambiar este ejercicio».
- **Seguimiento semanal** con chips («¿cómo fue?» + dolor) que ajusta la semana siguiente sin llamar a la IA.
- **Mi ciclo** (opcional, solo perfiles de mujer): duración, días de regla, anticonceptivo hormonal y síntomas. Adapta por **síntomas**, no por fases rígidas. **Los datos del ciclo se cifran, nunca se envían a Gemini y la entrenadora no los ve**; se exportan y se pueden borrar con un botón.

**Del plan al entreno**
- **Mis RM**: tabla con historial, importable desde el anexo del plan.
- **%RM → kg** en el plan del día (redondeo configurable, «por mano» en mancuernas, rampas en kg).
- **Registrar desde el plan:** el formulario llega con series, reps y kg.
- **Serie de test → nueva RM** (Epley; solo propone cambiarla si varía ≥ 5 %) y **APRE** 3/6/10.
- **Sesión mixta de verdad** (fuerza + técnica + pista en una sesión).
- **Cumplimiento del plan** por semana y bloque.

**Controles y reglas**
- **Control rápido** en Recuperación: squeeze, talón, salto, % de grasa y codo.
- **Avisos de «Mis reglas»** en Inicio, en la sesión de hoy y en el día del plan: squeeze y talón, codo, tendencia de peso y grasa, VFC con salto o squeeze, **tope de lanzamientos** (1,3 × la media de 4 semanas, 48 h entre sesiones, vuelta a lanzar) y **vídeo contado**. Umbrales editables en **Ajustes → Mis reglas**; ninguno es un dato personal fijo en el código.
- **Rendimiento:** los 3 mejores por implemento y su evolución.

**Competición**
- **Modo competición:** cuenta atrás D−n, checklist de la bolsa y **hoja de intentos 1–6** que se guarda como sesión de competición.
- **Temporada:** marcas en competición con tus líneas de objetivo.
- **Calendario .ics** para Google/Apple Calendar: solo títulos y fechas, enlace secreto y revocable.

**Uso diario**
- **Semana L–D** en Entreno con los lanzamientos frente al tope.
- **Plan de hoy y mañana sin conexión** (para la pista sin cobertura).
- **Recordatorios push:** «mañana toca…», control del lunes y pesarse L-X-V.
- **Búsqueda global** (sesiones, ejercicios, días del plan, tareas y apuntes).
- **Sensaciones al terminar** una sesión (zona, lado, dolor) que alimentan los avisos.

**Nutrición, finanzas y entrenadora**
- **Hidratos según el día** (lanzamientos, gimnasio o descanso).
- **Gastos deportivos** por temporada y competición.
- **Informe para la entrenadora:** enlace de solo lectura que caduca a los 7 días; sin ciclo, peso, VFC ni notas, y molestias solo si lo marcas.

**Arreglado**
- E2E: «ayer» en hora de Madrid (fallaba entre las 22:00 y las 24:00 UTC).

**Técnico**
- Una migración aditiva `v1_4_features` (tablas nuevas y columnas opcionales), probada sobre una copia de una BD v1.3 con datos.
- Variable opcional `DATA_ENCRYPTION_KEY` (si no está, se usa `TOTP_ENCRYPTION_KEY`). `LIFEOS_FAKE_AI=1` solo para la CI y los E2E.
- Rutas públicas con token (`/api/calendar/ics/…`, `/api/report/…`): 32 bytes aleatorios, solo el hash en la BD, límite por IP; `api-auth.test` las lista explícitamente.
- Tests: 310 (unitarios + integración con BD) y un E2E nuevo (`npm run e2e:v14`) en la CI.

## v1.3 — Planificación importada (6/10/2026)

**Nuevo**
- **Importar la planificación desde la app.** Se sube el zip del plan, o sus PDF «día a día», con vista previa antes de confirmar. Se importan:
  - los días;
  - las tablas de ejercicios: series × reps, %RM/carga, RIR, descanso y «Cómo lo hago»;
  - las rampas, el «Por qué», las reglas del bloque y los anexos.
- **Versiones del plan:**
  - A/B (Campeonato de Invierno);
  - el día de competición (sábado o domingo);
  - la rama «Si me clasifico», con fecha de competición.

  Cambiar de versión crea y retira las sesiones planificadas; lo hecho no se toca.
- **Reimportar** una versión nueva del plan: actualiza lo pendiente y deja como están las sesiones ya registradas.
- **Plan del día** legible en el móvil y **página del bloque** (objetivos, semanas, anexos y tabla de RM).
- **«Próximos 7 días»** en Entreno y **«Hoy toca»** en el inicio.
- **Registrar como hecha** cualquier sesión planificada, también las mixtas.
- Ciclos (temporada, bloques y semanas) y competiciones creados solos en el calendario.

**Arreglado**
- Editar una sesión ya no la desvincula de su ciclo.

**Técnico**
- Migración aditiva `v1_3_plan_import`, con las tablas `PlanMeso` y `PlanDay`.
- `fflate` (zip), con límites anti zip bomb.
- Tests con PDF sintéticos, integración con BD y un E2E nuevo (`npm run e2e:plan`) en la CI.
- Documentación: [guía de uso](docs/guia-usuario.md), [arquitectura](docs/arquitectura.md), `SECURITY.md` y `CONTRIBUTING.md`.
- Dependabot ya no propone saltos de versión mayor de TypeScript, ESLint ni `@types/node`: exigen migración.

## v1.2 — 20 mejoras (6/10/2026)

**Seguridad y operación**
- Verificación en dos pasos (TOTP) con códigos de recuperación.
- Registro de actividad y permisos del coach por ámbito.
- Logs para fail2ban, Semgrep, Dependabot y `/api/health` con healthcheck.
- Copias automáticas cifradas con restauración comprobada.
- `scripts/update.sh` con vuelta atrás automática.

**Uso diario**
- Temporizador de descanso, plantillas de sesión, comidas favoritas y gráfica de 1RM.
- Molestias y lesiones; calendario con el detalle del día.
- Notificaciones push.
- Importar del reloj (FIT/GPX/TCX) y extractos bancarios (CSV/Norma 43).
- Ingesta de apuntes en segundo plano.

## v1.1 — Seguridad y privacidad (6/10/2026)

**Seguridad**
- Registro cerrado por defecto, límites de intentos y bloqueo de cuenta.
- CSP con nonce y HSTS.
- Sesiones revocables; cambio de contraseña y de email.

**Privacidad y datos**
- Consentimiento expreso para la IA.
- Exportación y borrado de cuenta; copias cifradas.

**Funciones y operación**
- Editar sesiones, repetir la última de fuerza y recalcular el TSS.
- Tareas programadas y CI.

## v1.0 — Primera versión (5/10/2026)

- **Entrenamiento:** pista, técnica y fuerza, con un motor de carga (TSS, CTL/ATL/TSB, ACWR) y readiness.
- **Planificación:** periodización.
- **Nutrición:** con OpenFoodFacts y escáner de códigos de barras.
- **Finanzas:** de partida doble.
- **Astras AI:** RAG sobre apuntes, flashcards y coach semanal.
- **Plataforma:** PWA instalable; despliegue con Docker en Debian.
