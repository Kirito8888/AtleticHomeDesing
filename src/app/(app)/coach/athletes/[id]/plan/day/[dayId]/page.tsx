import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { ManualDayEditor } from "@/components/planning/manual-plan";
import { formatDate } from "@/lib/format";
import { pageFichaPlan } from "@/lib/managed/page";
import type { PlanBlock } from "@/lib/planning/plan-import/types";
import { prisma } from "@/lib/prisma";
import { exerciseOptions } from "@/lib/training/session-queries";

export const metadata = { title: "Editar día de la ficha · Atlenza" };

/** v3.11 E4 · Editar un día de un plan hecho a mano (o copiado) en una ficha. Los importados se corrigen en el fichero. */
export default async function EditFichaDayPage({ params }: { params: Promise<{ id: string; dayId: string }> }) {
  const { id, dayId } = await params;
  const { user, f } = await pageFichaPlan(id);
  const d = await prisma.planDay.findFirst({ where: { id: dayId, userId: id, meso: { source: "MANUAL" } } });
  if (!d) notFound();
  const blocks = d.content as PlanBlock[];
  const notes = blocks.flatMap((b) => (b.kind === "text" ? [b.text] : [])).join("\n\n");
  const rows = blocks.flatMap((b) => (b.kind === "table" ? b.rows : [])).map((r) => ({ exercise: r.exercise, sets: r.sets, load: r.load, rir: r.rir, rest: r.rest, how: r.how }));
  const [exercises, others] = await Promise.all([exerciseOptions(user.id), prisma.planDay.findMany({ where: { mesoId: d.mesoId, id: { not: d.id } }, select: { date: true } })]);
  const back = `/coach/athletes/${id}/plan`;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={back} className="inline-flex min-h-11 items-center underline underline-offset-2">← Plan de {f.alias}</Link>
      </p>
      <PageHeader title={d.title} description={d.date ? formatDate(d.date, { weekday: "long", day: "numeric", month: "long" }) : ""} />
      <ManualDayEditor
        dayId={d.id}
        athleteId={id}
        backHref={back}
        initial={{ title: d.title, durationMin: d.durationMin, type: d.type as "STRENGTH" | "TECHNICAL" | "TRACK" | "MIXED", notes, rows }}
        exercises={exercises.map((e) => e.name)}
        allWeeks={Boolean(d.date) && others.some((x) => x.date?.getUTCDay() === d.date!.getUTCDay())}
      />
    </>
  );
}
