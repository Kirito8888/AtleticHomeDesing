// v3.23 · Importes que se escriben a mano en los formularios de Finanzas.
import { formatDec } from "@/lib/format";

/** «12,50» → 1250; vacío, 0 o texto → null (nunca un 0 inventado). */
export function eurosToCents(s: string): number | null {
  const t = s.trim().replace(/\s|€/g, "");
  // Con coma decimal, el punto es de miles: «1.200,50». Sin coma, «1.200» también son mil doscientos.
  const n = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  if (!/^\d+(\.\d{1,2})?$/.test(n)) return null;
  const cents = Math.round(Number(n) * 100);
  return cents > 0 ? cents : null;
}

/** 1250 → «12,50»; 1200 → «12». `eurosToCents` lo vuelve a leer igual. */
export const centsToEuros = (c: number) => formatDec(c / 100, c % 100 ? 2 : 0);
