import { z } from "zod";

import { parseAmount } from "@/lib/clubs/fees";
import { isoDate } from "@/lib/date-schema";

/** v3.12 E9 · Cuotas de las fichas sin cuenta: apunte de la entrenadora, sin cobro ni pasarela. Puro. */

export const fichaFeeCreateSchema = z
  .object({
    concept: z.string().trim().min(1, "Falta el concepto").max(80),
    /** En euros, como lo escribe una persona («25,50»). */
    amount: z.string().max(20).refine((v) => parseAmount(v) !== null, "Importe no válido"),
    dueDate: isoDate,
  })
  .strict();
export const fichaFeeUpdateSchema = z.object({ status: z.enum(["PENDING", "PAID"]), paidAt: isoDate.optional() }).strict();
/** Borrador del ingreso tal y como lo ha revisado la entrenadora. El importe no viaja: es el de la cuota. */
export const feeIncomeSchema = z.object({ accountId: z.string().min(1).max(40), categoryId: z.string().max(40).nullable().optional(), date: isoDate, description: z.string().trim().min(1).max(120) }).strict();

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const monthOf = (iso: string) => iso.slice(0, 7);
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export interface FichaFee {
  id: string;
  concept: string;
  amountCents: number;
  dueDate: string;
  status: "PENDING" | "PAID";
  paidAt: string | null;
}

/**
 * Resumen de un mes: **cobrado** = pagado ese mes (venciera cuando venciera); **pendiente** = vence ese mes y sigue sin pagar;
 * **atrasado** = venció en un mes anterior y sigue sin pagar. Una cuota nunca suma en dos casillas del mismo mes.
 */
export function monthSummary<T extends FichaFee>(fees: T[], month: string) {
  const sum = (l: T[]) => l.reduce((t, f) => t + f.amountCents, 0);
  const paid = fees.filter((f) => f.status === "PAID" && f.paidAt && monthOf(f.paidAt) === month);
  const pending = fees.filter((f) => f.status === "PENDING" && monthOf(f.dueDate) === month);
  const late = fees.filter((f) => f.status === "PENDING" && monthOf(f.dueDate) < month);
  return { paid, pending, late, paidCents: sum(paid), pendingCents: sum(pending), lateCents: sum(late) };
}

/** Huella del ingreso en Finanzas: una cuota solo puede pasar una vez (único por usuaria), también si el movimiento sale de la papelera. */
export const feeIncomeKey = (feeId: string) => `managed-fee:${feeId}`;

/** ¿Aparece el alias como palabra(s) en el texto? El ingreso sobrevive al borrado de la ficha, así que no puede llevarlo. */
export function mentionsAlias(text: string, alias: string): boolean {
  const words = (s: string) => ` ${s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const a = words(alias);
  return a.trim() !== "" && words(text).includes(a);
}

/** Descripción propuesta: el concepto, salvo que lleve el alias. */
export const incomeDescription = (concept: string, alias: string) => (mentionsAlias(concept, alias) ? "Cuota de entrenamiento" : `Cuota · ${concept}`);
