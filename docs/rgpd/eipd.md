# Evaluación de impacto (EIPD, art. 35 RGPD) — plantilla

## 1. Descripción del tratamiento
Atlenza en un servidor propio: registro de entrenamiento, salud (recuperación, lesiones, dolor, ciclo, composición corporal, fotos, alergias, Apple Salud), nutrición, estudio y finanzas de sus usuarios. Una entrenadora puede llevar además **fichas de atletas sin cuenta** (alias, sin salud) y enviar menús. También hay vídeos de lanzamientos que se pueden compartir uno a uno con la entrenadora, y clubes con asistencia, tablón y coche compartido. [Número de personas previsto, quiénes son, cuántas menores de 18.]

**Por qué hace falta:** se juntan al menos dos criterios de la lista de la AEPD (art. 35.4): categorías especiales de datos y personas vulnerables (menores de 14 a 17 años). [Confirmar con un abogado.]

## 2. Necesidad y proporcionalidad
- **Minimización:**
  - sin consentimiento expreso, aparte y previo, el servidor no guarda salud; retirarlo la borra;
  - las fichas de atletas sin cuenta rechazan cualquier dato de salud;
  - a la IA va un resumen numérico sin identificar; el informe semanal del coach incluye además recuperación (sueño, VFC, FC en reposo, agujetas, readiness), que es salud, con el consentimiento de Atlenza IA **[Abogado: ¿basta como consentimiento explícito del art. 9.2.a?]**;
  - el entrenador/a ve solo los ámbitos permitidos.
- **Conservación:** plazos por defecto en `src/lib/privacy/retention.ts`, configurables.
- **Derechos:** atendidos desde la app (Ajustes → Privacidad y derechos), incluida la limitación.

## 3. Riesgos y medidas
| Riesgo | Probabilidad / impacto | Medidas |
|---|---|---|
| Acceso no autorizado a la cuenta | Media / alto | Argon2id, 2FA, llaves de acceso, bloqueo, alertas push, cierre de sesiones |
| Robo de la base de datos | Baja / muy alto | Salud cifrada con clave fuera de la BD, BD solo en localhost, copias cifradas, rotación de claves |
| Alteración del registro de actividad | Baja / medio | Cadena HMAC verificable en Ajustes |
| Filtración por enlaces compartidos | Media / alto | Token de 32 bytes con hash, caducidad de 7 días, revocables, bloqueados con la limitación |
| Transferencia a un proveedor de IA | — / medio | Consentimiento previo y revocable, datos sin identificar, nunca salud cifrada (la recuperación sí va en el informe semanal); con `LOCAL_AI_ONLY=true` no sale nada |
| Menor que registra salud sin entender el alcance | Media / alto | Edad mínima 14 años, texto llano, casilla sin marcar, retirada con borrado; [cómo se informa a los tutores] |
| La entrenadora ve más de lo que la atleta cree | Media / alto | Salud, nutrición y alergias con consentimientos separados que nunca nacen marcados; se retiran por separado |
| Atleta sin cuenta que no sabe que está en la app | Media / medio | Hoja informativa (`/legal/fichas`) antes de crear la ficha; exportar, limitar y borrar desde la ficha |
| Enlace para reclamar una ficha en manos de otra persona | Baja / alto | Un solo uso, caducidad, anulable, aviso a la entrenadora; las fichas no tienen salud |
| Consejo nutricional o de vuelta a la competición tomado como sanitario | Media / alto | Avisos en pantalla, propuestas que hay que aceptar; [quién puede enviar menús y con qué titulación] |
| Copias en un proveedor externo | Baja / muy alto | Cifradas con una clave que no está en el servidor; [proveedor, país y plazo de borrado; Google Drive si se conectó] |
| Menor que comparte un vídeo de su cuerpo | Media / alto | Nunca por defecto, casilla sin marcar, solo vínculo directo, sin descarga, revocable al momento; aviso de hablarlo en casa. **[Abogado]** |
| Quien recibe un vídeo graba su pantalla | Media / alto | No se puede impedir; se avisa antes de compartir |
| Una foto o un texto enviados a la IA revelan salud o a terceros | Media / medio | Consentimiento, foto no guardada, IA local para recetas y etiquetas |
| La voz dictada la procesa el fabricante del navegador | Media / medio | Opcional; la política lo dice; se puede escribir |
| Daño o conflicto en un trayecto compartido | Baja / alto | Solo mayores de 18, sin direcciones. **[Abogado: condiciones del club]** |
| Nombres de terceros en gastos compartidos | Media / bajo | Motes, sin contacto, nadie más los ve |
| Caída o pérdida de datos | Media / alto | Copias diarias verificadas, mensuales, copia fuera del servidor (opcional) |
| Vulnerabilidades de software | Media / alto | `npm audit`, Semgrep y Trivy en la CI; imágenes fijadas por versión; contenedores sin privilegios |

## 4. Riesgo residual y decisión
[Valoración y firma. Si el riesgo residual es alto, consulta previa a la AEPD (art. 36).]
