// v3.23 · Gastos compartidos: quién debe a quién. Puro (sin BD ni zod: lo usan componentes de cliente).

/** Reparto a partes iguales; los céntimos que sobran van a las primeras personas, así la suma es exacta. */
export function equalShares(totalCents: number, memberIds: string[]): Array<{ memberId: string; amountCents: number }> {
  if (!memberIds.length) return [];
  const base = Math.floor(totalCents / memberIds.length);
  const extra = totalCents - base * memberIds.length;
  return memberIds.map((memberId, i) => ({ memberId, amountCents: base + (i < extra ? 1 : 0) })).filter((s) => s.amountCents > 0);
}

export interface SplitMovement {
  paidById: string;
  amountCents: number;
  shares: Array<{ memberId: string; amountCents: number }>;
}

/** Saldo de cada persona: lo que pagó menos lo que le toca. Positivo = le deben; la suma es siempre 0. */
export function splitBalances(memberIds: string[], movements: SplitMovement[]): Map<string, number> {
  const b = new Map(memberIds.map((id) => [id, 0]));
  for (const m of movements) {
    b.set(m.paidById, (b.get(m.paidById) ?? 0) + m.amountCents);
    for (const s of m.shares) b.set(s.memberId, (b.get(s.memberId) ?? 0) - s.amountCents);
  }
  return b;
}

/** Pagos para quedar en paz: quien más debe paga a quien más se le debe (como mucho, personas − 1 pagos). */
export function settleUp(balances: Map<string, number>): Array<{ fromId: string; toId: string; amountCents: number }> {
  const left = [...balances].filter(([, c]) => c !== 0).map(([id, cents]) => ({ id, cents }));
  const out: Array<{ fromId: string; toId: string; amountCents: number }> = [];
  for (;;) {
    const from = left.reduce<(typeof left)[number] | null>((a, x) => (x.cents < (a?.cents ?? 0) ? x : a), null);
    const to = left.reduce<(typeof left)[number] | null>((a, x) => (x.cents > (a?.cents ?? 0) ? x : a), null);
    if (!from || !to) return out;
    const amountCents = Math.min(-from.cents, to.cents);
    out.push({ fromId: from.id, toId: to.id, amountCents });
    from.cents += amountCents;
    to.cents -= amountCents;
  }
}
