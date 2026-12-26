import { connection } from "next/server";

import { controller } from "@/lib/privacy/legal";

export const metadata = { title: "Información para atletas sin cuenta · Atlenza" };

/** v3.15 · Hoja informativa (arts. 13 y 14 RGPD) para la atleta cuya planificación se lleva en una ficha sin cuenta. Se imprime o se envía. */
export default async function FichasInfo() {
  await connection();
  const c = controller();
  return (
    <article>
      <h1>Información para atletas sin cuenta</h1>
      <p>Tu entrenador/a lleva tu planificación en Atlenza sin que tengas que registrarte. Esto es lo que guarda sobre ti y lo que puedes pedir.</p>
      <h2>Quién responde de tus datos</h2>
      <p>
        {c.name ?? "La persona que te entrena y te ha entregado esta hoja"}
        {c.nif ? ` · ${c.nif}` : ""}
        {c.address ? ` · ${c.address}` : ""}
        {c.email ? ` · ${c.email}` : ". Pídele su contacto antes de dar tu conformidad"}.
      </p>
      <h2>Qué se guarda</h2>
      <ul>
        <li>Un alias (no tu nombre real), tu año de nacimiento o categoría, disciplina y grupo.</li>
        <li>Tus planes, sesiones, marcas, tests de rendimiento y competiciones, y las notas de entrenamiento de quien te entrena.</li>
        <li>Si pagas una cuota: concepto, importe y fechas.</li>
        <li>
          <strong>Nada de salud:</strong> ni lesiones, ni dolor, ni ciclo, ni peso. La aplicación lo rechaza.
        </li>
      </ul>
      <p>El alias protege tu identidad, pero no te hace anónimo/a: quien te entrena sabe quién eres.</p>
      <h2>Para qué y con qué permiso</h2>
      <p>Para planificar y seguir tu entrenamiento. Se hace con tu conformidad (art. 6.1.a RGPD), que puedes retirar cuando quieras; lo hecho hasta entonces sigue siendo válido.</p>
      <h2>Quién lo ve y de dónde sale</h2>
      <p>
        Solo quien te entrena. Los datos vienen de ti o los anota esa persona. Si te envía un enlace con tu plan, cualquiera que lo tenga puede abrirlo hasta que caduque: no lo compartas. Quien administra el servidor guarda copias de seguridad cifradas.
      </p>
      <h2>Cuánto tiempo</h2>
      <p>Mientras te entrene. Al dejarlo, puedes pedir que se borre. En las copias de seguridad desaparece cuando se renuevan.</p>
      <h2>Tus derechos</h2>
      <p>
        Puedes pedir ver tus datos, una copia, corregirlos, borrarlos o que se deje de usarlos: díselo a quien te entrena y lo hace desde tu ficha. También puedes pedir un enlace para tener tu propia cuenta y decidirlo tú. Si no te atienden, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).
      </p>
      <h2>Edad</h2>
      <p>Hay que tener 14 años o más. Si eres menor de 18, enséñale esta hoja a tu madre, padre o tutor.</p>
    </article>
  );
}
