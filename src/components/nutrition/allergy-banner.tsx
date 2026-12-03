import { ALLERGEN_DISCLAIMER, allergenLabel } from "@/lib/nutrition/allergens";

type Shared = { shared: false } | { shared: true; items: { tag: string; kind: "ALLERGY" | "INTOLERANCE" }[]; other: string[] };

/** v3.6 NC14 · Alergias e intolerancias de la clienta para su profesional (solo lectura; solo con su consentimiento). */
export function AllergyBanner({ allergies }: { allergies: Shared }) {
  if (!allergies.shared)
    return (
      <p className="mb-3 rounded-md border p-2 text-sm text-muted-foreground" data-testid="allergies-hidden">
        Alergias de la clienta: no las comparte contigo. No des por hecho que no tiene.
      </p>
    );
  const none = !allergies.items.length && !allergies.other.length;
  return (
    <section className="mb-3 rounded-md border p-2 text-sm" aria-label="Alergias de la clienta" data-testid="allergies-shown">
      <h2 className="font-medium">Alergias e intolerancias de la clienta</h2>
      {none ? (
        <p className="text-muted-foreground">Ha activado compartirlas, pero no ha anotado ninguna.</p>
      ) : (
        <ul className="mt-1 grid gap-0.5">
          {allergies.items.map((i) => (
            <li key={i.tag}>
              {allergenLabel(i.tag)} <span className="text-xs text-muted-foreground">· {i.kind === "ALLERGY" ? "alergia" : "intolerancia"}</span>
            </li>
          ))}
          {allergies.other.map((o) => (
            <li key={o}>
              {o} <span className="text-xs text-muted-foreground">· otra (no se cruza con los alimentos)</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-muted-foreground">{ALLERGEN_DISCLAIMER}</p>
    </section>
  );
}
