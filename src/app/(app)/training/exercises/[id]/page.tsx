import Link from "next/link";
import { notFound } from "next/navigation";

import { MuscleFigure } from "@/components/figure/muscle-figure";
import { PageHeader } from "@/components/page-header";
import { ExerciseEditor } from "@/components/training/exercise-forms";
import { ExerciseVideo } from "@/components/training/exercise-video";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";
import { resolveAthleteId } from "@/lib/auth/session";
import { figureBody } from "@/lib/figure/body-service";
import { motionFor } from "@/lib/figure/motions";
import { hasMuscles, mergeWorked } from "@/lib/figure/muscles";
import { DIFFICULTY_LABEL, EQUIPMENT_LABEL, isEquipment } from "@/lib/training/exercise-equipment";
import { getExercise } from "@/lib/training/exercise-library";

export const metadata = { title: "Ejercicio · Atlenza" };

export default async function ExercisePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ athlete?: string }> }) {
  const user = await pageUser();
  const { id } = await params;
  const sp = await searchParams;
  const ownerId = await resolveAthleteId(user, sp.athlete, "SESSIONS");
  const ex = await getExercise(ownerId, id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const body = await figureBody(user.id);
  const editable = ex.mine && ownerId === user.id;
  const q = ownerId === user.id ? "" : `?athlete=${ownerId}`;
  return (
    <>
      <PageHeader title={ex.name} description={ex.global ? "Ejercicio del catálogo (solo lectura)." : undefined} />
      <p className="mb-3 text-sm">
        <Link href={`/training/exercises${q}`} className="underline underline-offset-4">
          ← Biblioteca
        </Link>
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-2 py-4">
          <CardContent className="grid gap-3 px-4">
            {editable ? (
              <ExerciseEditor id={ex.id} name={ex.name} description={ex.description ?? ""} kind={{ loadType: ex.loadType, primaryMuscle: ex.primaryMuscle, secondaryMuscles: ex.secondaryMuscles }} />
            ) : (
              <>
                <h2 className="text-sm font-semibold">Instrucciones técnicas</h2>
                {ex.equipment.length || ex.difficulty ? (
                  <dl className="grid gap-1 text-sm" aria-label="Datos del ejercicio">
                    {ex.equipment.length ? (
                      <div className="flex gap-2">
                        <dt className="text-muted-foreground">Equipo</dt>
                        <dd>{ex.equipment.filter(isEquipment).map((e) => EQUIPMENT_LABEL[e]).join(", ")}</dd>
                      </div>
                    ) : null}
                    {ex.difficulty ? (
                      <div className="flex gap-2">
                        <dt className="text-muted-foreground">Dificultad</dt>
                        <dd>{DIFFICULTY_LABEL[ex.difficulty]}</dd>
                      </div>
                    ) : null}
                    {ex.aliases.length ? (
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-muted-foreground">También</dt>
                        <dd>{ex.aliases.join(", ")}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
                <p className="whitespace-pre-wrap text-sm">{ex.description || "Sin instrucciones."}</p>
                {ex.catalogKey ? <p className="text-xs text-muted-foreground">Datos del ejercicio © MoveKit, CC BY 4.0 (ver «Acerca de»).</p> : null}
              </>
            )}
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardContent className="grid gap-3 px-4">
            <h2 className="text-sm font-semibold">Músculos</h2>
            <MuscleFigure body={body} worked={mergeWorked([ex])} motion={motionFor(ex.catalogKey)} />
            {!hasMuscles(ex) ? <p className="text-sm text-muted-foreground">Sin grupo muscular{editable ? ": pónselo arriba y se verá en la figura" : " asignado"}.</p> : null}
          </CardContent>
        </Card>
        {ex.global ? null : (
          <Card className="gap-2 py-4">
            <CardContent className="grid gap-3 px-4">
              <h2 className="text-sm font-semibold">Vídeo de demostración</h2>
              <ExerciseVideo id={ex.id} hasVideo={ex.hasVideo} bytes={ex.videoBytes ?? 0} editable={editable} athlete={ownerId === user.id ? undefined : ownerId} />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
