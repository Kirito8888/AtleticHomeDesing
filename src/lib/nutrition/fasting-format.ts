/** Duración de un ayuno en «h min». AT13: sin zod, para que los componentes de cliente que lo usan no metan zod en el JS de la página. */
export function formatElapsed(min: number): string {
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, "0")} min`;
}
