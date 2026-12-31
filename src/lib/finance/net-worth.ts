// v3.23 · Evolución mensual del patrimonio. Puro (sin BD ni zod).

export interface NetWorthRow {
  month: string; // YYYY-MM
  assetsCents: number;
  debtsCents: number; // negativo = deuda
  netCents: number;
}

/**
 * Cierre de cada mes, sumando lo que cambió. Empieza en el primer mes con apuntes (antes no hay dato, no es 0)
 * y un mes sin movimientos repite el cierre anterior.
 */
export function netWorthSeries(changes: Array<{ month: string; type: "ASSET" | "LIABILITY"; cents: number }>, currentMonth: string, months: number): NetWorthRow[] {
  const past = changes.filter((c) => c.month <= currentMonth);
  if (!past.length) return [];
  const byMonth = new Map<string, { a: number; l: number }>();
  for (const c of past) {
    const m = byMonth.get(c.month) ?? { a: 0, l: 0 };
    if (c.type === "ASSET") m.a += c.cents;
    else m.l += c.cents;
    byMonth.set(c.month, m);
  }
  const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
  const first = Math.min(...[...byMonth.keys()].map(idx));
  const out: NetWorthRow[] = [];
  let a = 0;
  let l = 0;
  for (let i = first; i <= idx(currentMonth); i++) {
    const month = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    const c = byMonth.get(month);
    a += c?.a ?? 0;
    l += c?.l ?? 0;
    out.push({ month, assetsCents: a, debtsCents: l, netCents: a + l });
  }
  return out.slice(-months);
}
