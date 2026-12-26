import { connection } from "next/server";

import { AUTHORSHIP_NOTICE, LEGAL_REVIEW_PENDING } from "@/lib/legal/notice";
import { ATTRIBUTION_NOTES, LAB_BADGE } from "@/lib/nutrition/reference/sources";
import { controller } from "@/lib/privacy/legal";

export const metadata = { title: "Aviso legal · Atlenza" };

/** v1.7 · Aviso legal (art. 10 LSSI). */
export default async function LegalNotice() {
  await connection();
  const c = controller();
  return (
    <article>
      <h1>Aviso legal</h1>
      <p>
        Titular: {c.name ?? "quien administra esta instalación, que aún no ha completado sus datos: pídeselos"}
        {c.nif ? ` · NIF ${c.nif}` : ""}
        {c.address ? ` · ${c.address}` : ""}
        {c.email ? ` · contacto: ${c.email}` : ""}.
      </p>
      <p>
        Atlenza es una herramienta personal de registro y análisis del entrenamiento, la salud, el estudio y las finanzas. Sus avisos (carga, molestias, ciclo, cribados) son pautas de prudencia, no diagnósticos médicos: ante cualquier duda, consulta con un profesional sanitario.
      </p>
      <p>Las estimaciones y proyecciones (marcas, progreso, previsiones) son orientativas y dependen de tus propios datos; no son una promesa de resultado.</p>
      <p>
        {AUTHORSHIP_NOTICE}. El software Atlenza es obra de David Ornelas Luna y solo puede usarse con su autorización por escrito (ver la{" "}
        <a href="https://github.com/Kirito8888/AtleticHomeDesing/blob/main/LICENSE">licencia</a> y las <a href="/legal/condiciones">condiciones de uso</a>). Cada instalación autorizada es responsabilidad de quien la administra.
      </p>
      <h2>Datos de alimentos</h2>
      <p>
        Los alimentos genéricos marcados como «{LAB_BADGE}» proceden de tablas oficiales de composición y se copian en tu instalación sin modificar sus cifras (los nombres en español son una traducción automática revisable):
      </p>
      <ul>
        <li>
          {ATTRIBUTION_NOTES.ciqual} Fuente: ANSES-CIQUAL, <a href="https://ciqual.anses.fr">ciqual.anses.fr</a>. Licencia: <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/">Licence Ouverte / Etalab 2.0</a>.
        </li>
        <li>
          {ATTRIBUTION_NOTES.usda} <a href="https://fdc.nal.usda.gov">fdc.nal.usda.gov</a>.
        </li>
        <li>
          Los productos con marca vienen de <a href="https://world.openfoodfacts.org">Open Food Facts</a> (base de datos bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>, © sus colaboradores).
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">{LEGAL_REVIEW_PENDING}</p>
    </article>
  );
}
