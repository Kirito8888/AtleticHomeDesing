import Link from "next/link";

import { PrefNumber } from "./pref-number";

/** v3.11 E11 · Retención de fichas archivadas: el plazo lo pone la entrenadora (sin valor de partida) y la app solo avisa, nunca borra. */
export function FichaRetention({ months, due }: { months: number | null; due: Array<{ id: string; name: string }> }) {
  return (
    <div className="mt-4 grid gap-3">
      {due.length ? (
        <section role="status" aria-label="Fichas que revisar" data-testid="retention-due" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <h2 className="font-medium">Archivadas hace más de {months} {months === 1 ? "mes" : "meses"}</h2>
          <p>Si ya no necesitas sus datos, bórralas (puedes exportarlas antes).</p>
          <ul>
            {due.map((f) => (
              <li key={f.id}>
                <Link href={`/coach/athletes/${f.id}`} className="inline-flex min-h-11 items-center underline underline-offset-2">{f.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <PrefNumber
        pref="fichaRetentionMonths"
        value={months}
        max={120}
        title="Retención de fichas archivadas"
        label="Avisarme a los (meses)"
        help="Vacío = sin aviso. Los datos no deben guardarse más tiempo del necesario: el plazo lo decides tú. La app avisa, no borra nada sola."
        submit="Guardar plazo"
        testId="retention-config"
      />
    </div>
  );
}
