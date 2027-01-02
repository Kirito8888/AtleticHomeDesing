import { connection } from "next/server";

import { RETENTION_DEFAULTS, retentionDays } from "@/lib/privacy/retention";
import { controller } from "@/lib/privacy/legal";

export const metadata = { title: "Política de privacidad · Atlenza" };

/** v1.7 · Política de privacidad (arts. 13 y 14 RGPD; LOPDGDD). Los datos del responsable vienen del entorno. */
export default async function PrivacyPolicy() {
  await connection();
  const c = controller();
  const d = retentionDays(process.env);
  return (
    <article>
      <h1>Política de privacidad</h1>
      {!c.name ? (
        <p>
          Esta es una instalación personal de Atlenza. Mientras la use solo su titular para fines personales, el RGPD no se aplica (art. 2.2.c, exención doméstica). Si te han dado una cuenta, pide al titular sus datos de contacto: debe completarlos aquí.
        </p>
      ) : null}
      <h2>Responsable</h2>
      <p>
        {c.name ?? "Titular de esta instalación"}
        {c.nif ? ` · ${c.nif}` : ""}
        {c.address ? ` · ${c.address}` : ""}
        {c.email ? ` · ${c.email}` : ""}
      </p>
      <h2>Qué datos y para qué</h2>
      <ul>
        <li>Cuenta (nombre, email, contraseña cifrada con Argon2id): para que puedas entrar. Base: ejecución del servicio que pides (art. 6.1.b).</li>
        <li>Entrenamiento, recuperación, comidas, estudio y finanzas que anotas: para calcular tu carga, avisos y resúmenes. Base: art. 6.1.b.</li>
        <li>
          Datos de salud (categoría especial): ciclo, salud de la mujer, molestias, <strong>recuperación (sueño, variabilidad cardiaca, frecuencia cardiaca, temperatura, saturación de oxígeno, respiración, glucosa, pasos y energía diaria de Apple Salud, lesiones)</strong> composición corporal, los marcadores de biometría propia que definas, el control de la mañana (las zonas y síntomas que tú nombres), el dolor que anotas tras cada sesión (durante, a la hora y al día siguiente), perímetros y pliegues del domingo y tus fotos de progreso. También tus alergias, suplementos y citas. Solo con tu consentimiento explícito (art. 9.2.a): te lo pedimos aparte, con una casilla sin marcar, antes de guardar el primero, y sin él no se guarda ninguno. Lo retiras en Ajustes → Privacidad y derechos, y al hacerlo se borran todos. El ciclo, la salud de la mujer, la composición corporal, la biometría propia, el control de la mañana, el dolor de sesión, las medidas y las fotos de progreso van cifrados; las medidas y las fotos solo las ves tú (nunca tu entrenador/a, la IA, los informes ni el calendario) y solo salen en la exportación si lo marcas. Los avisos de dolor tras la sesión solo se envían si los activas en Ajustes.
        </li>
        <li>
          Estadística de uso (qué rutas de la app abres): se guarda solo en este servidor para saber qué usas; base: interés legítimo (art. 6.1.f). Está activada por defecto y la desactivas en Ajustes → Uso; también puedes oponerte.
        </li>
        <li>
          Vídeos de tus lanzamientos: solo si los subes, para revisar tu técnica. Base: art. 6.1.b. Se guarda solo el trozo que marcas (más, como mucho, un instante anterior que no se ve al reproducirlo), sin sonido y cifrado. Solo los ves tú, salvo que elijas compartir un vídeo concreto con tu entrenador/a (ver «Con quién se comparten»). Nunca los ven tu club, la IA, los informes, los enlaces ni el calendario. Si en el vídeo sale otra persona, pídele permiso antes de subirlo; si es menor de 14 años, a su familia.
        </li>
        <li>
          Gastos compartidos: los nombres o motes de las personas con las que divides un gasto, y lo que debe cada una. Base: art. 6.1.b. Son apuntes tuyos: solo los ves tú, esas personas no reciben nada y no se cobra a nadie. Usa un nombre corto o un mote y no apuntes más datos suyos de los que necesites.
        </li>
        <li>
          Clubes: tu respuesta a los eventos, tu puesto en la lista de espera, la asistencia que apunta el staff, los avisos que publiques si eres del staff y, si eres mayor de edad y lo usas, el coche compartido (plazas, hora y un punto de encuentro de una lista cerrada; nunca tu dirección). Base: art. 6.1.b. El staff de tu club ve las respuestas, las esperas y la asistencia; el resto de atletas no. Quienes usan el coche compartido ven quién conduce, y quién va lo ven solo quien conduce y el staff. Los menores de edad no lo ven ni lo usan.
        </li>
        <li>Importaciones (archivos de actividad, Strava, extractos bancarios) y lo que anota tu entrenador/a: proceden de ti o de quien te entrena (art. 14).</li>
        <li>
          Si una profesional te atiende, puede tomar notas privadas sobre ti. Van cifradas, solo las ve ella y no salen en tu descarga: si quieres saber qué dicen, pídeselo (art. 15).
        </li>
        <li>
          Atletas sin cuenta: su entrenador/a guarda una ficha con un alias, sin salud. Lo que deben saber está en <a href="/legal/fichas">Información para atletas sin cuenta</a>.
        </li>
        <li>
          Si tu entrenador/a llevaba una ficha tuya sin cuenta (con un alias) y la reclamas con su enlace: heredas lo que había, o lo borras todo antes de empezar. Te pedimos la fecha de nacimiento para comprobar la edad mínima. Las notas de la ficha se borran.
        </li>
        <li>Registro de seguridad (IP y navegador de inicios de sesión y cambios): para proteger tu cuenta. Base: interés legítimo y obligación de seguridad (arts. 6.1.f y 32).</li>
        <li>Notificaciones: solo si las activas (ver «Con quién se comparten»).</li>
      </ul>
      <h2>Con quién se comparten</h2>
      <ul>
        <li>Nadie, salvo lo que tú decidas: tu entrenador/a o tu club (solo lo que marques; «recuperación y lesiones» son datos de salud y no los ven hasta que lo confirmas de forma expresa; «nutrición» —diario de comidas, objetivos e informe, solo lectura— tampoco nace marcada y tiene su propio consentimiento; nunca ciclo, salud de la mujer, composición corporal, peso, biometría propia, ayuno ni finanzas), enlaces temporales que creas (médica, fisio, entrenadora), los menús de comidas que tu profesional te envía (llegan como borrador y no entran en tu plan hasta que los aceptes, enteros o por días; solo con el permiso de nutrición), los alimentos y recetas que compartes (siempre como copia, con quien tienes vínculo o con un enlace de un solo uso que caduca; la otra persona decide si la guarda) y tu contacto de «Entreno sola».</li>
        <li>
          Vídeos de tus lanzamientos: ninguno se comparte por defecto. Puedes elegir, uno a uno y con una casilla sin marcar, los que ve tu entrenador/a con vínculo directo. Base: tu consentimiento (art. 6.1.a). Ve ese vídeo, con su fecha y su disciplina, y puede escribir comentarios; no ve tus medidas ni los demás vídeos, y no tiene botón de descarga, aunque nadie puede impedir que grabe su pantalla. Dejas de compartirlo cuando quieras, en el propio vídeo o en Ajustes → Privacidad y derechos, y deja de verlo al momento; también al romper el vínculo, limitar el tratamiento o borrar el vídeo. Sus comentarios se quedan con tu vídeo hasta que los borres tú, ella o el vídeo.
        </li>
        <li>
          Si reclamas una ficha, tu entrenador/a ve tu nombre y tu email, y lo que marques; y conserva, como contabilidad suya, las cuotas que apuntó (alias, concepto, importe, fechas y si están pagadas). Las tienes en tu exportación y se borran si borras tu cuenta.
        </li>
        <li>
          El proveedor de IA que tú elijas en Ajustes → IA (Google, OpenAI o compatible, Anthropic, o un modelo local de este servidor; si no eliges ninguno y el servidor tiene clave, Google Gemini, salvo que el servidor esté configurado «solo IA local»: entonces nada sale del servidor), solo si activas Atlenza IA: tus apuntes y preguntas; un resumen numérico de tus entrenos sin tu nombre; para el informe semanal del coach (se genera solo cada semana y cuando se pide), tus sesiones y competiciones con sus títulos, tus ciclos, disciplina, sexo, pasos y datos de tu recuperación (sueño, variabilidad y frecuencia cardiaca, agujetas y readiness), que son datos de salud (art. 9 RGPD; base: tu consentimiento explícito al activar Atlenza IA); si pides un plan con IA, tus respuestas, incluidas las zonas con molestias que marques. La IA nunca recibe tu ciclo, salud de la mujer, composición corporal, marcadores propios ni finanzas, y a un informe que pida tu entrenador/a solo entra tu recuperación si le diste ese permiso. Además, cuando tú lo pides, las fotos o descripciones de comidas y recetas que mandes para sacar un borrador (las fotos no se guardan). Si dictas en lugar de escribir, la voz la transcribe tu navegador con el servicio de su fabricante y a Atlenza solo llega el texto. Un proveedor externo puede tratarlos fuera del Espacio Económico Europeo según sus propias condiciones y garantías; un modelo local no los saca del servidor. Tu clave de API se guarda cifrada y no se comparte.
        </li>
        <li>
          Si activas las notificaciones push, pasan por el servicio de tu navegador o móvil (Apple, Google, Mozilla o Microsoft), con el contenido cifrado. Si vinculas Telegram, los avisos se envían por Telegram, que puede leer su texto y tratarlo fuera del Espacio Económico Europeo; pueden incluir comentarios de tus sesiones y los avisos de «Entreno sola». Si no lo quieres, no lo vincules.
        </li>
        <li>
          Las copias de seguridad van cifradas. La administración puede guardarlas en otro equipo o en un proveedor de almacenamiento, que no puede leerlas; pregúntale cuál y en qué país.
        </li>
        <li>OpenFoodFacts y Open-Meteo reciben solo búsquedas de alimentos y coordenadas de tu pista, sin datos tuyos.</li>
        <li>Las tablas CIQUAL y USDA (datos de laboratorio) las descarga el servidor de forma ocasional y en bloque; no se envía ningún dato tuyo y tus búsquedas no salen de la instalación.</li>
      </ul>
      <h2>Cuánto tiempo</h2>
      <ul>
        <li>Lo que anotas: mientras tengas cuenta; lo borras cuando quieras, y al borrar la cuenta se borra todo.</li>
        <li>Registro de seguridad: {d.AUDIT} días (por defecto {RETENTION_DEFAULTS.AUDIT}). Salidas de «Entreno sola»: {d.SAFETY_TRIPS} días. Enlaces caducados: {d.EXPIRED_LINKS} días.</li>
        <li>Vídeos de tus lanzamientos: mientras los guardes. Los de una sesión borrada se quedan 7 días en la papelera. No entran en las copias de seguridad: si el servidor falla, se pierden.</li>
        <li>Copias de seguridad cifradas: diarias de las últimas semanas y una mensual durante un año; tras borrar la cuenta, desaparece de ellas al rotar.</li>
      </ul>
      <h2>Tus derechos</h2>
      <p>
        Acceso, rectificación, supresión, limitación, portabilidad y oposición: desde la app, en Ajustes → Privacidad y derechos (descarga de todos tus datos, limitación con un interruptor, borrado de la cuenta).
        {c.email ? ` También escribiendo a ${c.email}.` : ""} Si no te atienden, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).
      </p>
      <h2>Seguridad</h2>
      <p>
        Conexión cifrada (HTTPS), datos de salud, fotos y vídeos cifrados (AES-256-GCM), contraseñas con Argon2id, verificación en dos pasos y llaves de acceso, registro de actividad encadenado, copias cifradas verificadas a diario y aviso de brechas a la AEPD en 72 horas cuando corresponda.
      </p>
      <h2>Edad</h2>
      <p>Hay que tener 14 años o más (art. 7 LOPDGDD). Con menos no se puede usar Atlenza.</p>
      <h2>Cookies</h2>
      <p>Solo cookies técnicas: la de tu sesión y otra que recuerda durante 180 días que ya has entrado desde ese navegador, para que los intentos fallidos de otra persona no te bloqueen (no lleva tu correo). Sin publicidad ni analítica: por eso no hay banner de cookies (art. 22.2 LSSI).</p>
    </article>
  );
}
