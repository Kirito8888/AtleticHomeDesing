/** v3.10.3 · NC14 · Aviso de alérgenos en una línea (comidas favoritas, recurrentes y foto). Informa; nunca bloquea. */
export function AllergenNote({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <span className="block whitespace-normal text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="allergen-warning">
      ⚠ {text}. Revisa la etiqueta.
    </span>
  );
}
