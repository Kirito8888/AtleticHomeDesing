import { z } from "zod";

import { isoDate } from "@/lib/date-schema";

const cents = z.number().int().positive().max(100_000_000);
const id = z.string().min(1).max(40);
export const MAX_PEOPLE = 20;
const personName = z.string().trim().min(1).max(40);

export const splitGroupSchema = z.object({ name: z.string().trim().min(1).max(80), people: z.array(personName).min(1).max(MAX_PEOPLE - 1) });
export const splitGroupPatchSchema = z.object({ name: z.string().trim().min(1).max(80), addPerson: personName, removePerson: id }).partial();
export const splitMovementSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("EXPENSE"),
    date: isoDate,
    description: z.string().trim().min(1).max(120),
    amountCents: cents,
    paidById: id,
    /** Quiénes participan, a partes iguales… */
    memberIds: z.array(id).min(1).max(MAX_PEOPLE).optional(),
    /** …o lo que toca a cada persona (debe sumar el total). */
    shares: z.array(z.object({ memberId: id, amountCents: cents })).min(1).max(MAX_PEOPLE).optional(),
  }),
  z.object({ kind: z.literal("SETTLEMENT"), date: isoDate, amountCents: cents, paidById: id, toId: id }),
]);
export type SplitMovementInput = z.infer<typeof splitMovementSchema>;
