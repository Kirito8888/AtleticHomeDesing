import { DietTemplatesPanel } from "@/components/nutrition/diet-templates-panel";
import { WeightGoalPanel } from "@/components/nutrition/weight-goal-panel";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { dietOverview } from "@/lib/nutrition/diet-service";
import { getWeightGoalView } from "@/lib/nutrition/weight-goal-service";

export const metadata = { title: "Dietas y peso objetivo · Atlenza" };

/** NC8: plantillas genéricas de dieta (borrador + aceptar) y peso objetivo con barreras de seguridad. Sin IA y solo para ti. */
export default async function DietasPage() {
  const user = await pageUser();
  const [diet, goal] = await Promise.all([dietOverview(user.id), getWeightGoalView(user.id)]);
  return (
    <>
      <PageHeader title="Dietas y peso objetivo" description="Plantillas genéricas que rellenan tu plan de macros como borrador, y un peso objetivo con topes de seguridad. Sin IA y solo para ti." />
      <div className="grid gap-4">
        <WeightGoalPanel view={goal} />
        <DietTemplatesPanel view={diet} />
      </div>
    </>
  );
}
