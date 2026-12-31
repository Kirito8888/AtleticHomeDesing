# Roadmap v3.21 a v3.28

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
- [ ] Metas de ahorro con fecha y cuota mensual
- [ ] Saldo previsto a 30, 60 y 90 días con suscripciones, viajes y cuotas
- [ ] Detectar suscripciones en los extractos y proponerlas
- [ ] Evolución mensual del patrimonio
- [ ] Gastos compartidos (quién debe a quién; solo apuntes, sin cobros)

## v3.24 · Estudio, tarjetas
- [ ] Repaso con FSRS conservando el historial y las fechas actuales
- [ ] Tarjetas con huecos
- [ ] Tarjetas con partes tapadas de una imagen
- [ ] Importar y exportar mazos de Anki

## v3.25 · Estudio y Nutrición
- [ ] Escuchar el resumen con la voz del móvil
- [ ] Mapa mental del tema
- [ ] Describir una comida por voz o texto y revisar el borrador
- [ ] Receta desde una foto
- [ ] Despensa que descuenta de la lista de la compra
- [ ] Avisos de alérgenos donde corresponda

## v3.26 · Clubes
- [ ] Pasar lista con asistencia real y porcentaje
- [ ] Eventos semanales repetidos
- [ ] Aforo y lista de espera
- [ ] Tablón de avisos sin respuestas
- [ ] Coche compartido sin guardar direcciones particulares

## v3.27 · Atletismo
- [ ] Talonamiento estructurado (carrera, marcas, viento)
- [ ] Puntos World Athletics, solo si la licencia de las tablas lo permite
- [ ] Plan de viaje con cambio de huso
- [ ] Superponer dos vídeos míos

## v3.28 · Vídeo con la entrenadora
- [ ] Compartir un vídeo concreto y que pueda comentarlo: nunca por defecto, uno a uno, con consentimiento propio, revocable al momento, sin descarga, sin acceso del club ni de la IA y con prueba de aislamiento entre cuentas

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
