/** v3.4 NC2 · Hora de pared de Madrid de un instante, «HH:mm» (seguro para el navegador; sin dependencias). */
export function madridTimeOf(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}
